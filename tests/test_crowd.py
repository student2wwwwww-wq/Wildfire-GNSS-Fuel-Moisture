"""Simulated GNSS-T measurements used only for algorithm tests."""

from datetime import UTC, datetime, timedelta

import pytest

from app.crowd import Experiment, Signal, Simulation, evaluate, simulate, windows


def records(days=1):
    return [
        Signal(
            time=datetime(2025, 1, day, 18, tzinfo=UTC) + timedelta(seconds=15 * i),
            satellite=satellite,
            raw_db=day + 1,
            corrected_db=day,
            azimuth=azimuth,
            elevation=40,
        )
        for day in range(1, days + 1)
        for i in range(240)
        for satellite, azimuth in [("G01", 180), ("G02", 300)]
    ]


@pytest.mark.parametrize("duration", [5, 10, 20])
def test_window_qc_and_duplicates(duration):
    data = records()
    rows = windows(data + [data[0]], duration)
    assert len(rows) == 60 // duration
    first = rows[0]
    assert first["eligible"]
    assert first["coverage"] == 1
    assert first["valid_count"] == 8 * duration
    assert first["mean_corrected_db"] == 1
    assert first["fixed_sector_db"] == 2
    bad = data[0].model_copy(update={"valid": False})
    assert windows([bad], duration)[0]["valid_rate"] == 0
    assert not windows(data[::2], duration)[0]["eligible"]
    with pytest.raises(ValueError, match="Conflicting"):
        windows(data + [bad], duration)


def test_full_midday_gate_and_holdout():
    data = records(4)
    assert evaluate(data, Experiment())["window_count"] == 0
    result = evaluate(data[::-1], Experiment(midday_end_utc=19))
    assert result["training_dates"] == ["2025-01-01", "2025-01-02", "2025-01-03"]
    assert result["testing_dates"] == ["2025-01-04"]
    assert result["effective_rate"] == 1
    assert result["mlp"]["count"] == 6
    assert result["common_windows"]["geometry"]["mae"] == 0
    assert result["common_windows"]["fixed_sector"]["mae"] == 1


@pytest.mark.parametrize("distribution", ["uniform", "clustered"])
def test_simulation_keeps_labels_and_repeats(distribution):
    config = Simulation(
        distribution=distribution,
        devices=1,
        days=2,
        visits_per_day=2,
        repeat_probability=1,
        stations=17,
    )
    output = simulate(config)
    assert output == simulate(config)
    assert output["repeat_visit_rate"] == 0.75
    assert output["station_coverage"] == 1 / 17
    assert all(record["mode"] == "SIMULATED" for record in output["observations"])
