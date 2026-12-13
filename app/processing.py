from base64 import b64decode

from sqlalchemy import select

from app import db, research, schemas, vehicle
from app.receiver import parse_receiver
from app.reflectometry import analyze_arc
from app.transmission import match


def epochs(c, common, device, batch):
    records = list(batch.records)
    for file in batch.files:
        geometry = (
            b64decode(file.geometry_b64, validate=True) if file.geometry_b64 else None
        )
        decoded = parse_receiver(
            b64decode(file.content_b64, validate=True),
            file.format,
            geometry=geometry,
            gps_week=file.gps_week,
            gps_utc_offset_s=file.gps_utc_offset_s,
            binary_gps_fine=file.binary_gps_fine,
        )
        records.extend(schemas.PairedReading(role=file.role, **row) for row in decoded)
    if not 1 <= len(records) <= 5000:
        raise ValueError("Expected 1 to 5000 observations")
    rows = [
        dict(id=db.uid(), device_id=device["id"], **common, **r.model_dump())
        for r in records
    ]
    c.execute(db.raw.insert(), rows)
    protocol = schemas.Protocol.model_validate(
        c.scalar(
            select(db.experiments.c.config).where(
                db.experiments.c.id == common["experiment_id"]
            )
        )
    )
    pairs = match(c, common, protocol, rows)
    research.save_windows(c, common, pairs)
    return {
        "count": len(rows),
        "matched_count": len(pairs),
        "corrected_count": sum(p["quality"] for p in pairs),
        "latest_timestamp": max(r.time for r in records),
    }


def sample(c, common, device, batch):
    site = (
        c.execute(select(db.sites).where(db.sites.c.id == common["site_id"]))
        .mappings()
        .one()
    )
    if (batch.lat, batch.lon) != (site["lat"], site["lon"]):
        raise ValueError("Use the registered sample site coordinates")
    lfmc = 100 * (batch.fresh_g - batch.dry_g) / batch.dry_g
    c.execute(
        db.samples.insert().values(
            **common,
            **batch.model_dump(
                include={
                    "sample_id",
                    "species",
                    "time",
                    "quality",
                    "fresh_g",
                    "dry_g",
                    "material",
                    "uncertainty",
                }
            ),
            value=lfmc,
            metadata={"replicate": batch.replicate, "method": batch.method},
        )
    )
    return {
        "count": 1,
        "moisture_percent": lfmc,
        "material": batch.material,
        "latest_timestamp": batch.time,
    }


def arc(c, common, device, batch):
    if not all(s.quality for s in batch.samples):
        raise ValueError("Arc contains rejected measurements")
    fit = analyze_arc(
        [r.model_dump() for r in batch.samples],
        antenna_height_m=batch.antenna_height_m,
        stationary=batch.stationary,
        azimuth_mask=batch.azimuth_mask,
    )
    s = batch.samples[0]
    metadata = {
        **fit,
        "prn": s.prn,
        "constellation": s.constellation,
        "signal": s.signal,
        "frequency_hz": s.frequency_hz,
        "antenna_height_m": batch.antenna_height_m,
        "start": s.time.isoformat(),
        "azimuth_mask": batch.azimuth_mask,
    }
    c.execute(
        db.arcs.insert().values(
            **common,
            time=batch.samples[-1].time,
            quality=True,
            metadata=metadata,
            **{k: fit[k] for k in ("phase_deg", "amplitude_vv", "reflector_height_m")},
        )
    )
    return dict(count=1, latest_timestamp=batch.samples[-1].time, **fit)


def session(c, common, device, batch):
    profile = (
        c.execute(select(db.vehicles).where(db.vehicles.c.device_id == device["id"]))
        .mappings()
        .one()
    )
    summary = vehicle.summarize(
        batch,
        profile["capability"],
        antenna=profile["report"].get("antenna"),
    )
    times = [p.time for p in batch.records]
    uid = db.uid()
    c.execute(
        db.sessions.insert().values(
            id=uid,
            device_id=device["id"],
            session_id=batch.session_id,
            start=min(times),
            end=max(times),
            moving=batch.moving,
            summary=summary,
        )
    )
    seen = set()
    rows = []
    for p in batch.records:
        s = p.satellite
        key = (
            (p.time, s.constellation, s.prn, s.signal, s.frequency_hz)
            if s
            else (p.time,)
        )
        if key in seen:
            raise ValueError("Duplicate vehicle measurement")
        seen.add(key)
        rows.append(
            {
                "session": uid,
                "run": common["run"],
                "time": p.time,
                "quality": p.quality,
                "measurements": p.model_dump(mode="json", exclude={"time", "quality"}),
            }
        )
    c.execute(db.mobile.insert(), rows)
    return dict(count=len(rows), latest_timestamp=max(times), **summary)


HANDLERS = {
    "um980": (schemas.Epochs, epochs),
    "fixed_ir": (schemas.Arc, arc),
    "field": (schemas.Sample, sample),
    "vehicle": (schemas.VehicleBatch, session),
}


def process(c, receipt, path, device):
    model, handler = HANDLERS[receipt["source"]]
    batch = model.model_validate_json(path.read_bytes())
    common = dict(
        **receipt,
        site_id=device["site_id"],
        experiment_id=device["experiment_id"],
        mode=batch.mode,
    )
    result = handler(c, common, device, batch)
    if receipt["source"] == "um980" or (
        receipt["source"] == "field" and batch.material == "living" and batch.quality
    ):
        result["correlation_counts"] = research.refresh(
            c,
            receipt["run"],
            receipt["source"],
            device["site_id"],
            device["experiment_id"],
        )
    return dict(**result, acquisition_mode=batch.mode)
