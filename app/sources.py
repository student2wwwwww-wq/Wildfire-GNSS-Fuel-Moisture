import csv
import io
import json
import os
from datetime import UTC, datetime

import httpx
from pydantic import TypeAdapter
from sqlalchemy import select

from app import db, research
from app.archive import ingest
from app.config import digest
from app.public_data import fetch_public, parse_public
from app.schemas import Location, Product, Time

REGISTRY = {
    "um980": ("research", "Unicore UM980 research logger"),
    "field": ("research", "Field sampling protocol"),
    "fixed_ir": ("research", "Fixed GNSS-IR arcs"),
    "vehicle": ("opt_in", "Operator-declared gateway"),
    "pbo_h2o": ("historical", "PBO H2O / EarthScope v1"),
    "zenodo_nmri": ("published_aggregate", "Feldman et al. 10.5281/zenodo.23655671"),
    "dryad_field": ("historical", "Varga & Jones 10.5061/dryad.rjdfn2zkw"),
    "dryad_model": ("modeled", "Varga & Jones 10.5061/dryad.rjdfn2zkw"),
    "nasa_cddis": ("archive", "NASA CDDIS RINEX discovery via CMR"),
    "earthscope_rinex": ("archive", "EarthScope ground GNSS observation files"),
    "nasa_cygnss": ("catalog_only", "NASA CYGNSS spaceborne GNSS-R"),
    "firms": ("context", "NASA FIRMS VIIRS NOAA-20 NRT"),
    "calfire": ("context", "CAL FIRE incidents"),
    "simulation": ("simulated", "Seeded parking visits"),
}
IMPORTABLE = {
    "dryad_field",
    "dryad_model",
    "zenodo_nmri",
    "pbo_h2o",
    "firms",
    "calfire",
}


def seed(c):
    existing = set(c.scalars(select(db.sources.c.id)))
    for source, (mode, attribution) in REGISTRY.items():
        if source not in existing:
            c.execute(
                db.sources.insert().values(
                    id=source, mode=mode, attribution=attribution
                )
            )


def load_products(c, common, path, options):
    source = common["source"]
    args = {}
    table = db.nmri
    if source == "pbo_h2o":
        args = {"site_id": options.site_id, "good_flags": options.good_flags}
    elif source == "dryad_model":
        args = {"bbox": options.bbox, "start": options.start, "end": options.end}
        table = db.predictions
    elif source == "dryad_field":
        table = db.samples
    known = {}
    latest = None
    count = 0
    inserted = 0
    pending = []

    def flush(rows):
        # Two bounded reads of the pinned model can overlap at grid edges.
        if table is db.predictions:
            ids = [item["id"] for item in rows]
            existing = set(c.scalars(select(table.c.id).where(table.c.id.in_(ids))))
            rows = [item for item in rows if item["id"] not in existing]
        if rows:
            c.execute(table.insert(), rows)
        return len(rows)

    for record in parse_public(source, path, **args):
        row = Product.model_validate(record)
        site = source + ":" + row.site_id
        if source == "dryad_field":
            # Some named field sites have multiple published coordinate pairs.
            site += f":{row.lat},{row.lon}"
            row.metadata["station"] = row.site_id
        if site not in known:
            existing = (
                c.execute(select(db.sites).where(db.sites.c.id == site))
                .mappings()
                .first()
            )
            if not existing:
                c.execute(
                    db.sites.insert().values(
                        id=site, lat=row.lat, lon=row.lon, context={}
                    )
                )
            known[site] = (
                (existing["lat"], existing["lon"]) if existing else (row.lat, row.lon)
            )
        if known[site] != (row.lat, row.lon):
            raise ValueError(
                "Station coordinates changed. Resolve site identity before import."
            )
        uid = digest(
            json.dumps(
                [site, row.time.isoformat(), row.species, row.metadata.get("line")]
            ).encode()
        )
        values = dict(
            **common,
            id=uid,
            site_id=site,
            time=row.time,
            mode=REGISTRY[source][0],
            value=row.value,
            quality=row.quality,
            uncertainty=row.uncertainty,
            metadata={
                **row.metadata,
                "context": options.context.model_dump(exclude_none=True),
            },
        )
        if table is not db.nmri:
            values.update(species=row.species)
        if table is db.samples:
            values.update(material="living", sample_id=row.id or uid)
        pending.append(values)
        count += 1
        latest = max(row.time, latest or row.time)
        if len(pending) == 1000:
            inserted += flush(pending)
            pending.clear()
    if pending:
        inserted += flush(pending)
    if not count:
        raise ValueError("No matching product records")
    counts = {}
    if source in ("dryad_field", "pbo_h2o"):
        counts = research.refresh(c, common["run"], source, next(iter(known)))
    return {
        "count": inserted,
        "selected": count,
        "latest_timestamp": latest,
        "correlation_counts": counts,
        "mode": REGISTRY[source][0],
    }


class CalFire:
    url = "https://incidents.fire.ca.gov/umbraco/api/IncidentApi/List?inactive=true"

    def endpoint(self, options=None):
        return self.url

    def records(self, data, ingested):
        for item in json.loads(data):
            if item.get("Type") != "Wildfire":
                continue
            yield (
                item["UniqueId"],
                item["Started"],
                item["Updated"],
                item["Latitude"],
                item["Longitude"],
                item.get("Perimeter"),
                {
                    "name": item.get("Name"),
                    "url": item.get("Url"),
                    "final": item.get("Final"),
                    "confidence": item.get("Confidence"),
                },
            )


class Firms:
    default_day_range = 2

    def endpoint(self, options=None):
        key = os.getenv("FIRMS_MAP_KEY")
        if not key:
            raise ValueError("FIRMS_MAP_KEY required")
        days = getattr(options, "day_range", None) or self.default_day_range
        return f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{key}/VIIRS_NOAA20_NRT/-125,32,-114,43/{days}"

    @property
    def url(self):
        return self.endpoint()

    def records(self, data, ingested):
        reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
        if not {"latitude", "longitude", "acq_date", "acq_time", "confidence"} <= set(
            reader.fieldnames or []
        ):
            raise ValueError("Unexpected FIRMS response")
        for item in reader:
            t = datetime.strptime(
                item["acq_date"] + item["acq_time"].zfill(4), "%Y-%m-%d%H%M"
            ).replace(tzinfo=UTC)
            event = digest(
                json.dumps(
                    [
                        item["latitude"],
                        item["longitude"],
                        t.isoformat(),
                        item.get("satellite"),
                    ]
                ).encode()
            )
            yield (
                event,
                t,
                t,
                item["latitude"],
                item["longitude"],
                None,
                {
                    "confidence": item["confidence"],
                    "satellite": item.get("satellite"),
                    "retrieved": ingested.isoformat(),
                    "update_basis": "acquisition",
                },
            )


FIRE = {"calfire": CalFire(), "firms": Firms()}


def load_fire(c, common, path):
    source = common["source"]
    count = 0
    latest = None
    instant = TypeAdapter(Time)
    for event, time, updated, lat, lon, perimeter, metadata in FIRE[source].records(
        path.read_bytes(), db.now()
    ):
        when, revision = instant.validate_python(time), instant.validate_python(updated)
        point = Location(lat=lat, lon=lon)
        latest = max(latest or when, when)
        key = digest(json.dumps([source, event, revision.isoformat()]).encode())
        if c.scalar(select(db.fire.c.id).where(db.fire.c.id == key)):
            continue
        site = "fire:" + key
        c.execute(db.sites.insert().values(id=site, **point.model_dump(), context={}))
        c.execute(
            db.fire.insert().values(
                id=key,
                **common,
                site_id=site,
                time=when,
                updated=revision,
                event_id=event,
                metadata=metadata,
                perimeter=perimeter,
                mode="context",
                quality=bool(lat or lon),
            )
        )
        count += 1
    return {"count": count, "latest_timestamp": latest, "mode": "context"}


def synchronize(engine, root, source, options):
    if source not in IMPORTABLE:
        raise ValueError("Source unavailable for automated import")
    if source != "firms" and options.day_range is not None:
        raise ValueError("day_range is only supported for firms")
    if source == "dryad_model" and not (options.start and options.end and options.bbox):
        raise ValueError("Select a date range and bbox for the model archive")
    if source in FIRE:
        response = httpx.get(FIRE[source].endpoint(options), timeout=60)
        response.raise_for_status()
        params = (
            {"day_range": options.day_range or FIRE[source].default_day_range}
            if source == "firms"
            else None
        )
        return ingest(
            engine, root, source, response.content, load_fire, parameters=params
        )
    file = fetch_public(source, root / "public", site_id=options.site_id)
    return ingest(
        engine,
        root,
        source,
        file,
        lambda c, common, path: load_products(c, common, path, options),
        parameters=options.model_dump(mode="json"),
    )
