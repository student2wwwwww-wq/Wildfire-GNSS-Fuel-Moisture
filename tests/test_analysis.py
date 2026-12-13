"""Synthetic points used only to verify matching, regression and safeguards."""

import json
from datetime import UTC, datetime, timedelta

import pytest

from app.analysis import MatchPolicy, Point, correlate


def point(i, source="test_index", **changes):
    fields = {
        "id": str(i),
        "time": datetime(2025, 1, 1, tzinfo=UTC) + timedelta(days=i),
        "lat": 34,
        "lon": -118,
        "source": source,
        "value": i,
        "species": "test-species",
        "vegetation": "shrub",
        "conditions": "site-A",
        "footprint_m": 20,
        "uncertainty": 0.2,
    }
    return Point(**(fields | changes))


@pytest.mark.parametrize(
    "change",
    [
        {"lat": 35},
        {"lat": 34.001},
        {"quality": False},
        {"species": "different"},
        {"conditions": "different"},
        {"vegetation": "different"},
        {"source": "unknown"},
        {"uncertainty": 1},
        {"footprint_m": None},
        {"time": "2025-01-03T00:00:01Z"},
    ],
)
def test_filter_each_point_before_averaging(change):
    policy = MatchPolicy(
        max_indicator_uncertainty=0.5, indicator_sources=["test_index"]
    )
    result = correlate([point(0, **change)], [point(0, "field")], policy)
    assert result["matched_count"] == 0
    assert result["status"] == "INSUFFICIENT_MATCHED_OBSERVATIONS"
    assert "pearson" not in result["stats"]


def test_only_explicit_opt_in_allows_missing_metadata():
    index = point(1, uncertainty=None)
    field = point(1, "field")
    assert not correlate([index], [field], MatchPolicy())["matches"]
    assert (
        correlate([index], [field], MatchPolicy(allow_unknown=True))["matched_count"]
        == 1
    )
    with pytest.raises(ValueError, match="species"):
        correlate([index], [field, point(2, "field", species="x")], MatchPolicy())


def test_repeated_day_counts_once_and_regression_uses_daily_means():
    indices = [point(i) for i in range(6)]
    indices.extend([point(1, id="a", value=0), point(1, id="b", value=2)])
    field = [point(i, "field", value=3 * i + 10) for i in range(6)]
    result = correlate(indices, field, MatchPolicy())
    assert result["matched_count"] == 6
    assert len(result["matches"][1]["indicator_ids"]) == 3
    assert result["stats"]["pearson"] == pytest.approx(1)
    assert result["stats"]["slope"] == pytest.approx(3)
    assert result["stats"]["rmse"] == pytest.approx(0)
    assert result["stats"]["spearman_p"] == pytest.approx(2 / 720)
    assert result["seasonal"]["DJF"]["matched_count"] == 6
    assert result["anomalies"]["pearson"] == pytest.approx(1)
    json.dumps(result, allow_nan=False)


def test_positive_lag_means_indicator_leads_lfmc():
    indices = [point(i) for i in range(5)]
    field = [point(i + 7, "field") for i in range(5)]
    result = correlate(indices, field, MatchPolicy())
    assert result["matched_count"] == 0
    assert result["lags"]["7"]["matched_count"] == 5
    assert result["lags"]["-7"]["matched_count"] == 0
    assert (
        "pearson"
        not in correlate(
            indices, [point(i, "field", value=1) for i in range(5)], MatchPolicy()
        )["stats"]
    )
