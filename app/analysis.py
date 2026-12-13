"""Screen and compare one site/indicator against measured LFMC for one species."""

from bisect import bisect_left, bisect_right
from collections import defaultdict
from datetime import UTC, timedelta
from math import asin, cos, radians, sin, sqrt
from statistics import fmean
from typing import Annotated

import numpy as np
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from scipy import stats


class Point(BaseModel):
    model_config = ConfigDict(
        extra="forbid", allow_inf_nan=False, str_strip_whitespace=True
    )

    id: str = Field(min_length=1)
    time: AwareDatetime
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    value: float
    source: str = Field(min_length=1)
    species: str | None = Field(None, min_length=1)
    vegetation: str | None = Field(None, min_length=1)
    conditions: str | None = Field(None, min_length=1)
    quality: bool = True
    footprint_m: float | None = Field(None, ge=0)
    uncertainty: float | None = Field(None, ge=0)


class MatchPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    max_distance_m: float = Field(1000, ge=0)
    max_hours: float = Field(24, ge=0, le=8760)
    min_pairs: int = Field(5, ge=4)
    max_indicator_uncertainty: float | None = Field(None, ge=0)
    max_lfmc_uncertainty: float | None = Field(None, ge=0)
    indicator_sources: list[str] | None = None
    lfmc_sources: list[str] | None = None
    allow_unknown: bool = False
    lag_days: list[Annotated[int, Field(ge=-3650, le=3650)]] = Field(
        default_factory=lambda: [-7, 7], max_length=20
    )


def _eligible(point, sources, limit, allow_unknown):
    if not point.quality or (sources is not None and point.source not in sources):
        return False
    if not allow_unknown and None in (
        point.species,
        point.vegetation,
        point.conditions,
        point.footprint_m,
        point.uncertainty,
    ):
        return False
    return limit is None or (
        point.uncertainty is not None and point.uncertainty <= limit
    )


def _distance(a, b):
    lat = radians(a.lat - b.lat)
    lon = radians(a.lon - b.lon)
    hav = (
        sin(lat / 2) ** 2
        + cos(radians(a.lat)) * cos(radians(b.lat)) * sin(lon / 2) ** 2
    )
    return 12_742_000 * asin(sqrt(min(1, hav)))


def _compatible(a, b, distance, policy):
    if distance > policy.max_distance_m:
        return False
    if (
        a.footprint_m is not None
        and b.footprint_m is not None
        and distance > a.footprint_m + b.footprint_m
    ):
        return False
    for field in ("species", "vegetation", "conditions"):
        left, right = getattr(a, field), getattr(b, field)
        if left and right and left.casefold() != right.casefold():
            return False
    return True


def _matches(indicators, samples, policy, lag):
    # Screen every candidate before aggregation so a daily mean cannot hide a failed match.
    times = [x.time for x in indicators]
    tolerance = timedelta(hours=policy.max_hours)
    candidates = defaultdict(list)
    for sample in samples:
        center = sample.time.astimezone(UTC) - timedelta(days=lag)
        start = bisect_left(times, center - tolerance)
        end = bisect_right(times, center + tolerance)
        for x in indicators[start:end]:
            distance = _distance(x, sample)
            if _compatible(x, sample, distance, policy):
                dates = (
                    x.time.astimezone(UTC).date(),
                    sample.time.astimezone(UTC).date(),
                )
                candidates[dates].append(
                    (abs((x.time - center).total_seconds()), distance, x, sample)
                )

    def priority(dates):
        closest = min(item[:2] for item in candidates[dates])
        return (*closest, dates)

    used_x, used_y = set(), set()
    pairs = []
    for xday, yday in sorted(candidates, key=priority):
        if xday in used_x or yday in used_y:
            continue
        used_x.add(xday)
        used_y.add(yday)
        items = candidates[xday, yday]
        xs = {(x.source, x.id): x for _, _, x, _ in items}
        ys = {(y.source, y.id): y for _, _, _, y in items}
        pairs.append(
            {
                "indicator_date": xday.isoformat(),
                "sample_date": yday.isoformat(),
                "indicator": fmean(x.value for x in xs.values()),
                "lfmc": fmean(y.value for y in ys.values()),
                "indicator_ids": sorted(xs),
                "sample_ids": sorted(ys),
                "max_distance_m": max(row[1] for row in items),
                "max_residual_hours": max(row[0] for row in items) / 3600,
                "latest_sample": max(y.time for y in ys.values())
                .astimezone(UTC)
                .isoformat(),
            }
        )
    return sorted(pairs, key=lambda p: p["sample_date"])


def _statistics(rows, minimum):
    unsupported = {
        "status": "INSUFFICIENT_MATCHED_OBSERVATIONS",
        "matched_count": len(rows),
    }
    if len(rows) < minimum:
        return unsupported
    x, y = np.asarray(rows, dtype=float).T
    if np.ptp(x) == 0 or np.ptp(y) == 0:
        return unsupported
    pearson = stats.pearsonr(x, y)
    spearman = stats.spearmanr(x, y)
    rank_p = spearman.pvalue
    if len(x) <= 500:
        # Centered rank dot products have a fixed denominator under permutations.
        rx, ry = stats.rankdata(x), stats.rankdata(y)
        rx -= rx.mean()
        ry -= ry.mean()
        rank_p = stats.permutation_test(
            (rx,),
            lambda sample, axis: (sample * ry).sum(axis=axis),
            permutation_type="pairings",
            random_state=42,
            n_resamples=1999,
            batch=64,
        ).pvalue
    fit = stats.linregress(x, y)
    error = y - (fit.slope * x + fit.intercept)
    return {
        "status": "OK",
        "matched_count": len(rows),
        "pearson": float(pearson.statistic),
        "pearson_p": float(pearson.pvalue),
        "pearson_ci95": list(map(float, pearson.confidence_interval())),
        "spearman": float(spearman.statistic),
        "spearman_p": float(rank_p),
        "slope": float(fit.slope),
        "intercept": float(fit.intercept),
        "r_squared": float(fit.rvalue**2),
        "mae": float(np.mean(abs(error))),
        "rmse": float(np.sqrt(np.mean(error**2))),
    }


def correlate(
    indicators: list[Point], samples: list[Point], policy: MatchPolicy
) -> dict:
    """Pass one indicator type and one field species per call, grouped by site."""
    latest = max((p.time for p in indicators + samples), default=None)
    xs = sorted(
        (
            p
            for p in indicators
            if _eligible(
                p,
                policy.indicator_sources,
                policy.max_indicator_uncertainty,
                policy.allow_unknown,
            )
        ),
        key=lambda p: p.time,
    )
    ys = [
        p
        for p in samples
        if _eligible(
            p, policy.lfmc_sources, policy.max_lfmc_uncertainty, policy.allow_unknown
        )
    ]
    if len({p.species.casefold() for p in ys if p.species}) > 1:
        raise ValueError("Analyze each LFMC species separately")
    pairs = _matches(xs, ys, policy, 0)
    rows = [(p["indicator"], p["lfmc"]) for p in pairs]
    overall = _statistics(rows, policy.min_pairs)
    seasons = defaultdict(list)
    months = defaultdict(list)
    for pair, row in zip(pairs, rows, strict=True):
        month = int(pair["sample_date"][5:7])
        seasons[("DJF", "MAM", "JJA", "SON")[(month % 12) // 3]].append(row)
        months[month].append(row)
    anomalies = []
    for group in months.values():
        if len(group) >= 3:
            anomalies.extend(np.asarray(group) - np.mean(group, axis=0))
    lags = {}
    for lag in policy.lag_days:
        lagged = _matches(xs, ys, policy, lag)
        lags[str(lag)] = _statistics(
            [(p["indicator"], p["lfmc"]) for p in lagged], policy.min_pairs
        )
    return {
        "status": overall["status"],
        "matched_count": len(pairs),
        "latest_timestamp": latest.astimezone(UTC).isoformat() if latest else None,
        "latest_matched_sample": pairs[-1]["latest_sample"] if pairs else None,
        "policy": policy.model_dump(mode="json"),
        "matches": pairs,
        "stats": overall,
        "seasonal": {
            key: _statistics(group, policy.min_pairs) for key, group in seasons.items()
        },
        "anomalies": _statistics(anomalies, policy.min_pairs),
        "lags": lags,
    }
