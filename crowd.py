"""Replay fixed-site signal windows and simulate spatial coverage independently."""

import math
from collections import defaultdict
from datetime import UTC, date, timedelta
from random import Random
from statistics import fmean, pstdev
from typing import Literal, Self

import numpy as np
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

Duration = Literal[5, 10, 20]


class Signal(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    time: AwareDatetime
    raw_db: float
    corrected_db: float | None
    azimuth: float | None = Field(ge=0, lt=360)
    elevation: float | None = Field(ge=0, le=90)
    satellite: str = Field(min_length=1)
    valid: bool = True

    @model_validator(mode="after")
    def require_geometry(self) -> Self:
        if self.valid and None in (self.corrected_db, self.azimuth, self.elevation):
            raise ValueError("Valid windows need corrected signal and geometry")
        return self


class Experiment(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    minutes: Duration = 10
    midday_start_utc: int = Field(18, ge=0, lt=24)
    midday_end_utc: int = Field(22, gt=0, le=24)
    sector_start: float = Field(90, ge=0, lt=360)
    sector_end: float = Field(270, ge=0, le=360)
    min_coverage: float = Field(0.75, gt=0, le=1)
    test_fraction: float = Field(0.25, gt=0, lt=1)
    seed: int = Field(42, ge=0, le=4294967295)

    @model_validator(mode="after")
    def check_ranges(self) -> Self:
        if (
            self.midday_end_utc <= self.midday_start_utc
            or self.sector_start == self.sector_end
        ):
            raise ValueError(
                "Specify a positive UTC interval and a nonempty azimuth sector"
            )
        return self


def _window_rows(signals, config):
    buckets = defaultdict(dict)
    for signal in signals:
        instant = signal.time.astimezone(UTC)
        start = instant.replace(
            minute=instant.minute // config.minutes * config.minutes,
            second=0,
            microsecond=0,
        )
        key = (instant, signal.satellite)
        if key in buckets[start] and buckets[start][key] != signal:
            raise ValueError("Conflicting satellite observation within a window")
        buckets[start][key] = signal
    for start, batch in sorted(buckets.items()):
        good = [s for s in batch.values() if s.valid]
        slots = {int((s.time - start).total_seconds() // 15) for s in good}
        coverage = len(slots) / (config.minutes * 4)
        satellites = len({s.satellite for s in good})
        width = (config.sector_end - config.sector_start) % 360 or 360
        sector = [
            s.raw_db for s in good if (s.azimuth - config.sector_start) % 360 < width
        ]
        yield {
            "start": start.isoformat(),
            "minutes": config.minutes,
            "valid_count": len(good),
            "total_count": len(batch),
            "satellite_count": satellites,
            "valid_rate": len(good) / len(batch),
            "coverage": coverage,
            "eligible": coverage >= config.min_coverage and satellites >= 2,
            "mean_raw_db": fmean(s.raw_db for s in good) if good else None,
            "mean_corrected_db": fmean(s.corrected_db for s in good) if good else None,
            "std_db": pstdev(s.corrected_db for s in good) if good else None,
            "mean_elevation": fmean(s.elevation for s in good) if good else None,
            "az_sin": fmean(math.sin(math.radians(s.azimuth)) for s in good)
            if good
            else None,
            "az_cos": fmean(math.cos(math.radians(s.azimuth)) for s in good)
            if good
            else None,
            "fixed_sector_db": fmean(sector) if sector else None,
        }


def windows(
    signals: list[Signal], minutes: int, config: Experiment | None = None
) -> list[dict]:
    return list(_window_rows(signals, config or Experiment(minutes=minutes)))


FEATURES = (
    "mean_raw_db",
    "mean_corrected_db",
    "std_db",
    "mean_elevation",
    "az_sin",
    "az_cos",
    "valid_count",
    "satellite_count",
    "valid_rate",
    "coverage",
)


def _errors(truth, prediction):
    error = truth - np.asarray(prediction)
    return {
        "count": len(error),
        "mae": float(np.mean(abs(error))),
        "rmse": float(np.sqrt(np.mean(error**2))),
    }


def evaluate(
    signals: list[Signal], config: Experiment, *, include_predictions: bool = False
) -> dict:
    """Reconstruct the full-midday corrected signal on future dates."""
    groups = defaultdict(list)
    for row in _window_rows(signals, config):
        if config.midday_start_utc <= int(row["start"][11:13]) < config.midday_end_utc:
            groups[row["start"][:10]].append(row)
    expected = (config.midday_end_utc - config.midday_start_utc) * 60 // config.minutes
    targets = {}
    for day, rows in groups.items():
        if sum(row["coverage"] for row in rows) >= config.min_coverage * expected:
            count = sum(row["valid_count"] for row in rows)
            targets[day] = (
                sum(
                    row["mean_corrected_db"] * row["valid_count"]
                    for row in rows
                    if row["valid_count"]
                )
                / count
            )
    available = [row for day in targets for row in groups[day] if row["eligible"]]
    days = sorted({row["start"][:10] for row in available})
    valid = sum(row["valid_count"] for rows in groups.values() for row in rows)
    total = sum(row["total_count"] for rows in groups.values() for row in rows)
    summary = {
        "target": "full_midday_corrected_db",
        "config": config.model_dump(),
        "eligible_dates": days,
        "window_count": len(available),
        "valid_rate": valid / total if total else 0,
        "effective_rate": len(available) / (expected * len(groups)) if groups else 0,
    }
    split = math.floor(len(days) * (1 - config.test_fraction))
    if split < 2 or split == len(days):
        return {**summary, "status": "INSUFFICIENT_MATCHED_OBSERVATIONS"}
    features = np.array([[row[k] for k in FEATURES] for row in available])
    target = np.array([targets[row["start"][:10]] for row in available])
    cutoff = sum(row["start"][:10] < days[split] for row in available)
    model = make_pipeline(
        StandardScaler(),
        MLPRegressor(
            hidden_layer_sizes=(8,),
            solver="lbfgs",
            random_state=config.seed,
            max_iter=1000,
        ),
    )
    model.fit(features[:cutoff], target[:cutoff])
    prediction = model.predict(features[cutoff:])
    truth = target[cutoff:]
    test = available[cutoff:]
    corrected = np.array([row["mean_corrected_db"] for row in test])
    sector = np.array([row["fixed_sector_db"] for row in test], dtype=float)
    common = np.isfinite(sector)
    comparison = {}
    if common.any():
        comparison = {
            "mlp": _errors(truth[common], prediction[common]),
            "geometry": _errors(truth[common], corrected[common]),
            "fixed_sector": _errors(truth[common], sector[common]),
        }
    output = {
        **summary,
        "status": "OK",
        "training_dates": days[:split],
        "testing_dates": days[split:],
        "mlp": _errors(truth, prediction),
        "geometry": _errors(truth, corrected),
        "fixed_sector_rate": float(common.mean()),
        "common_windows": comparison,
    }
    if include_predictions:
        output["test_series"] = [
            {
                "start": row["start"],
                "truth_db": float(y_true),
                "mlp_db": float(y_mlp),
                "geometry_db": float(y_geo),
                "fixed_sector_db": float(y_sec) if math.isfinite(y_sec) else None,
                "valid_count": row["valid_count"],
                "coverage": row["coverage"],
            }
            for row, y_true, y_mlp, y_geo, y_sec in zip(
                test, truth, prediction, corrected, sector, strict=True
            )
        ]
    return output


class BenchmarkDemo(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    days: int = Field(8, ge=4, le=14)
    midday_start_utc: int = Field(18, ge=0, lt=23)
    midday_end_utc: int = Field(20, gt=1, le=24)
    b0_db: float = Field(1.4, ge=-5, le=5)
    frame_bias_db: float = Field(2.2, ge=0, le=6)
    noise_db: float = Field(0.35, ge=0.05, le=2.0)
    dropout_rate: float = Field(0.05, ge=0, le=0.35)
    seed: int = Field(42, ge=0, le=4294967295)

    @model_validator(mode="after")
    def check_window(self) -> Self:
        if self.midday_end_utc <= self.midday_start_utc:
            raise ValueError("Specify a positive midday UTC interval")
        if self.midday_end_utc - self.midday_start_utc > 4:
            raise ValueError("Keep synthetic demo midday interval within 4 hours")
        return self


def benchmark_demo(config: BenchmarkDemo) -> dict:
    """Run real windowing and MLP reconstruction on seeded synthetic UM980 data (no DB writes)."""
    from datetime import datetime

    rng = Random(config.seed)
    span_minutes = (config.midday_end_utc - config.midday_start_utc) * 60
    slots = span_minutes * 4  # 15-second cadence
    signals: list[Signal] = []
    sample_epochs: list[dict] = []

    for d in range(config.days):
        day_base = 5.4 + 1.5 * math.sin(2 * math.pi * d / max(5, config.days - 1))
        day_start = datetime(
            2025, 6, 1, config.midday_start_utc, 0, tzinfo=UTC
        ) + timedelta(days=d)
        for slot in range(slots):
            instant = day_start + timedelta(seconds=slot * 15)
            frac = slot / max(1, slots - 1)
            sat_specs = (
                (
                    "GPS-07",
                    (95.0 + 130.0 * frac) % 360.0,
                    22.0 + 38.0 * math.sin(math.pi * frac),
                ),
                (
                    "GPS-12",
                    (215.0 + 115.0 * frac) % 360.0,
                    18.0 + 34.0 * math.cos(0.5 * math.pi * frac),
                ),
                (
                    "GPS-24",
                    (325.0 + 95.0 * frac) % 360.0,
                    28.0 + 30.0 * math.sin(0.5 * math.pi * (1 - frac)),
                ),
            )
            for sat, az, el in sat_specs:
                valid = rng.random() >= config.dropout_rate
                frame_db = config.frame_bias_db * (
                    0.6 * math.cos(math.radians(az - 140.0)) + 0.4 * (1.0 - el / 90.0)
                )
                # Smooth residual elevation/azimuth path-length effect inside the canopy
                canopy_geom = 0.85 * (
                    1.0 - math.sin(math.radians(el))
                ) + 0.45 * math.sin(math.radians(az - 180.0))
                corrected = day_base + canopy_geom + rng.gauss(0.0, config.noise_db)
                raw = corrected + config.b0_db + frame_db
                signals.append(
                    Signal(
                        time=instant,
                        satellite=sat,
                        raw_db=raw,
                        corrected_db=corrected if valid else None,
                        azimuth=az if valid else None,
                        elevation=el if valid else None,
                        valid=valid,
                    )
                )
                if d == 0 and sat == "GPS-07" and slot % 8 == 0:
                    ref_cn0 = 46.5 - 3.5 * (1.0 - math.sin(math.radians(el)))
                    sample_epochs.append(
                        {
                            "time": instant.isoformat(),
                            "satellite": sat,
                            "azimuth": round(az, 1),
                            "elevation": round(el, 1),
                            "reference_cn0_dbhz": round(ref_cn0, 2),
                            "test_cn0_dbhz": round(ref_cn0 - raw, 2),
                            "raw_db": round(raw, 3),
                            "b0_db": config.b0_db,
                            "frame_db": round(frame_db, 3),
                            "corrected_db": round(corrected, 3) if valid else None,
                            "valid": valid,
                        }
                    )

    evaluations = {}
    for minutes in (5, 10, 20):
        exp = Experiment(
            minutes=minutes,
            midday_start_utc=config.midday_start_utc,
            midday_end_utc=config.midday_end_utc,
            seed=config.seed,
            min_coverage=0.6,
        )
        evaluations[str(minutes)] = evaluate(signals, exp, include_predictions=True)

    return {
        "mode": "SIMULATED_BENCHMARK",
        "synthetic": True,
        "notice": "Synthetic paired UM980 benchmark run in memory with real app.crowd algorithms; no database rows written.",
        "target": "full_midday_corrected_db",
        "config": config.model_dump(),
        "sample_epochs": sample_epochs,
        "evaluations": evaluations,
    }


class Simulation(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    devices: int = Field(10, ge=1, le=10000)
    visits_per_day: int = Field(2, ge=1, le=288)
    days: int = Field(7, ge=1, le=365)
    distribution: Literal["uniform", "clustered"] = "uniform"
    minutes: Duration = 10
    stations: int = Field(25, ge=1, le=10000)
    repeat_probability: float = Field(0.2, ge=0, le=1)
    seed: int = 42
    start_date: date = date(2000, 1, 1)

    @model_validator(mode="after")
    def check_size(self) -> Self:
        if self.devices * self.days * self.visits_per_day > 50000:
            raise ValueError("Limit each experiment to 50,000 simulated visits")
        if self.visits_per_day * self.minutes > 1440:
            raise ValueError("Session duration exceeds available parking time")
        if (date.max - self.start_date).days < self.days - 1:
            raise ValueError("Simulation dates exceed the calendar range")
        return self


def simulate(config: Simulation) -> dict:
    """Sample a synthetic square lattice of candidate stations."""
    rng = Random(config.seed)
    side = math.ceil(math.sqrt(config.stations))
    records = []
    visited = set()
    seen = set()
    for device in range(config.devices):
        last = None
        for offset in range(config.days):
            day = config.start_date + timedelta(days=offset)
            slots = sorted(
                rng.sample(range(1440 // config.minutes), config.visits_per_day)
            )
            for slot in slots:
                if last is not None and rng.random() < config.repeat_probability:
                    station = last
                elif config.distribution == "uniform":
                    station = rng.randrange(config.stations)
                else:
                    while True:
                        x = math.floor(rng.gauss(side / 2, side / 6))
                        y = math.floor(rng.gauss(side / 2, side / 6))
                        station = y * side + x
                        if (
                            0 <= x < side
                            and 0 <= y < side
                            and station < config.stations
                        ):
                            break
                last = station
                records.append(
                    {
                        "mode": "SIMULATED",
                        "device": device,
                        "date": day.isoformat(),
                        "start_minute": slot * config.minutes,
                        "minutes": config.minutes,
                        "station": station,
                        "grid_x": station % side,
                        "grid_y": station // side,
                        "repeat": (device, station) in seen,
                    }
                )
                seen.add((device, station))
                visited.add(station)
    return {
        "mode": "SIMULATED",
        "config": config.model_dump(mode="json"),
        "station_coverage": len(visited) / config.stations,
        "repeat_visit_rate": 1 - len(seen) / len(records),
        "observations": records,
    }
