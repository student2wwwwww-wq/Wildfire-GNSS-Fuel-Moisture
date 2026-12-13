from datetime import datetime, timedelta

from fastapi.encoders import jsonable_encoder
from sqlalchemy import select, text

from app import crowd, db
from app.analysis import MatchPolicy, Point, correlate


def points(c, table, criteria):
    query = (
        select(table, db.sites.c.lat, db.sites.c.lon, db.sites.c.context)
        .join(db.sites, db.sites.c.id == table.c.site_id)
        .where(*criteria)
    )
    for row in c.execute(query).mappings():
        context = {**row["context"], **row["metadata"].get("context", {})}
        if row.get("species"):
            context["species"] = row["species"]
        if row.get("uncertainty") is not None:
            context["uncertainty"] = row["uncertainty"]
        value = row["corrected_db"] if table is db.transmission else row["value"]
        if value is not None and row["metadata"].get("precision") != "period":
            yield Point(
                **{
                    k: row[k] for k in ("id", "lat", "lon", "time", "source", "quality")
                },
                value=value,
                **context,
            )


def compare(c, indicator, site_id, species, policy, experiment_id=None, mode=None):
    table = db.nmri if indicator == "nmri" else db.transmission
    conditions = [table.c.site_id == site_id]
    if experiment_id:
        conditions.append(table.c.experiment_id == experiment_id)
    if mode:
        conditions.append(table.c.mode == mode)
    xs = list(points(c, table, conditions))
    criteria = [db.samples.c.species == species, db.samples.c.material == "living"]
    if c.dialect.name == "postgresql":
        # Broad-phase GiST search. The final spherical distance and footprint checks
        # are identical across backends. Pad for ellipsoid/sphere differences.
        criteria.append(
            text("""
          ST_DWithin(ST_SetSRID(ST_MakePoint(sites.lon, sites.lat),4326)::geography,
          (SELECT ST_SetSRID(ST_MakePoint(origin.lon, origin.lat),4326)::geography
           FROM sites AS origin WHERE origin.id=:station), :radius)
        """).bindparams(station=site_id, radius=policy.max_distance_m * 1.01 + 1)
        )
    ys = list(points(c, db.samples, criteria))
    result = correlate(xs, ys, policy)
    result.update(
        indicator=indicator,
        site_id=site_id,
        species=species,
        experiment_id=experiment_id,
        mode=mode,
        latest_indicator=max((x.time for x in xs), default=None),
    )
    return jsonable_encoder(result)


def refresh(c, run, source, site_id=None, experiment_id=None):
    species = c.scalars(
        select(db.samples.c.species).where(db.samples.c.material == "living").distinct()
    ).all()
    counts = {}
    for indicator, table in (("nmri", db.nmri), ("gnss_t", db.transmission)):
        query = (
            select(table.c.site_id, table.c.experiment_id, table.c.mode)
            .where(table.c.quality.is_(True))
            .distinct()
        )
        if source == "um980":
            if indicator != "gnss_t":
                continue
            query = query.where(
                table.c.site_id == site_id, table.c.experiment_id == experiment_id
            )
        elif source == "pbo_h2o":
            if indicator != "nmri":
                continue
            query = query.where(table.c.site_id == site_id)
        for site, experiment, mode in c.execute(query).all():
            config = (
                c.scalar(
                    select(db.experiments.c.config).where(
                        db.experiments.c.id == experiment
                    )
                )
                if experiment
                else {}
            )
            policy = MatchPolicy(**config.get("match_policy", {}))
            for plant in species:
                report = compare(c, indicator, site, plant, policy, experiment, mode)
                report["trigger"] = source
                received = set(
                    c.scalars(
                        select(db.samples.c.id).where(
                            db.samples.c.run == run,
                            db.samples.c.species == plant,
                            db.samples.c.material == "living",
                            db.samples.c.quality.is_(True),
                        )
                    )
                )
                report["field_sample_received"] = bool(received)
                report["new_matched_field_sample"] = any(
                    key in received
                    for pair in report["matches"]
                    for _, key in pair["sample_ids"]
                )
                count = report["matched_count"]
                counts[f"{indicator}:{site}:{experiment}:{mode}:{plant}"] = count
                c.execute(
                    db.results.insert().values(
                        run=run,
                        site_id=site,
                        indicator=indicator,
                        species=plant,
                        created=db.now(),
                        matched_count=count,
                        analysis=report,
                    )
                )
    return counts


def signals(c, site, experiment, mode, start=None, end=None):
    t, r = db.transmission.c, db.raw.c
    query = (
        select(
            t.time, t.raw_db, t.corrected_db, t.azimuth, t.elevation, t.quality, r.prn
        )
        .join_from(db.transmission, db.raw, t.test == r.id)
        .where(
            t.site_id == site,
            t.experiment_id == experiment,
            t.mode == mode,
            r.constellation == "GPS",
            r.signal == "L1CA",
            r.frequency_hz == 1575420000,
        )
    )
    if start:
        query = query.where(t.time >= start, t.time < end)
    return [
        crowd.Signal(
            **{k: v for k, v in row.items() if k not in ("prn", "quality")},
            valid=row["quality"],
            satellite=f"GPS-{row['prn']}",
        )
        for row in c.execute(query.order_by(t.time)).mappings()
    ]


def save_windows(c, common, pairs):
    buckets = set()
    for pair in pairs:
        t = pair["time"]
        buckets.add(t.replace(minute=t.minute // 20 * 20, second=0, microsecond=0))
    site, experiment, mode = (common[k] for k in ("site_id", "experiment_id", "mode"))
    for start in buckets:
        series = signals(
            c, site, experiment, mode, start, start + timedelta(minutes=20)
        )
        for minutes in (5, 10, 20):
            for row in crowd.windows(series, minutes):
                c.execute(
                    db.windows.insert().values(
                        site_id=site,
                        experiment_id=experiment,
                        mode=mode,
                        run=common["run"],
                        start=datetime.fromisoformat(row["start"]),
                        minutes=minutes,
                        features=row,
                    )
                )
