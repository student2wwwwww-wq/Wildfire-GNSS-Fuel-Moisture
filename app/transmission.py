from datetime import timedelta

from sqlalchemy import select

from app import db


def difference(reference, test, calibration):
    raw = reference["cn0_dbhz"] - test["cn0_dbhz"]
    az, el = test["azimuth"], test["elevation"]
    matched = []
    if calibration and az is not None and el is not None:
        for c in calibration.frame:
            if (
                c.az_min <= az < c.az_max
                and c.el_min <= el
                and (el < c.el_max or el == c.el_max == 90)
            ):
                matched.append(c)
    flags = []
    corrected = None
    meta = {
        k: test[k]
        for k in ("prn", "constellation", "signal", "frequency_hz", "device_id")
    }
    meta.update(
        flags=flags, delta_s=abs((reference["time"] - test["time"]).total_seconds())
    )
    if not calibration:
        flags.append("NO_CALIBRATION")
    elif any(
        test[k] != getattr(calibration, k)
        for k in ("constellation", "signal", "frequency_hz")
    ):
        flags.append("UNCALIBRATED_CHANNEL")
    elif any(r["metadata"].get("qc") == "INVALID_GEOMETRY" for r in (reference, test)):
        flags.append("INVALID_GEOMETRY")
    elif az is None or el is None:
        flags.append("MISSING_GEOMETRY")
    elif len(matched) != 1:
        flags.append("MISSING_OR_AMBIGUOUS_FRAME")
    else:
        corrected = raw - calibration.b0_db - matched[0].db
        meta.update(
            calibration_id=calibration.id,
            b0_db=calibration.b0_db,
            frame_db=matched[0].db,
        )
    return {
        "raw_db": raw,
        "corrected_db": corrected,
        "azimuth": az,
        "elevation": el,
        "metadata": meta,
        "quality": corrected is not None,
        "reference": reference["id"],
        "test": test["id"],
        "time": test["time"],
    }


def match(connection, common, protocol, rows):
    raw = db.raw.c
    tolerance = timedelta(seconds=protocol.tolerance_s)
    used = set()
    pairs = []
    for row in sorted(rows, key=lambda r: (r["time"], r["role"])):
        if not row["quality"] or row["id"] in used:
            continue
        other = "test" if row["role"] == "reference" else "reference"
        taken = db.transmission.c[other]
        candidates = select(db.raw).where(
            *(
                raw[key] == row[key]
                for key in (
                    "device_id",
                    "mode",
                    "experiment_id",
                    "site_id",
                    "constellation",
                    "prn",
                    "signal",
                    "frequency_hz",
                )
            ),
            raw.role == other,
            raw.quality.is_(True),
            raw.time.between(row["time"] - tolerance, row["time"] + tolerance),
            ~select(taken).where(taken == raw.id).exists(),
        )
        options = [
            r for r in connection.execute(candidates).mappings() if r["id"] not in used
        ]
        if not options:
            continue
        partner = min(options, key=lambda r: (abs(r["time"] - row["time"]), r["time"]))
        ref, test = (row, partner) if other == "test" else (partner, row)
        pair = difference(ref, test, protocol.calibration)
        pairs.append({**common, **pair})
        used.update([ref["id"], test["id"]])
    if pairs:
        connection.execute(db.transmission.insert(), pairs)
    return pairs
