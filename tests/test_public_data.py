"""All generated test data are synthetic, including station names and field values."""

import json
from datetime import UTC, datetime

import netCDF4
import numpy as np
import pytest

from app.public_data import fetch_public, parse_public


def test_dryad_preserves_growth_class_and_precision(tmp_path):
    path = tmp_path / "field.csv"
    path.write_text(
        "site,date,latitude,longitude,fuel,percent\n"
        "fixture,2010-02-03,34,-118,chamise_old_growth,93\n"
        "fixture,2010-02-03,34,-118,black sage,81\n"
    )
    old, sage = parse_public("dryad_field", path)
    assert old["time"] == datetime(2010, 2, 3, tzinfo=UTC)
    assert old["metadata"]["precision"] == "day"
    assert old["species"] == "chamise_old_growth" and old["value"] == 93
    assert sage["species"] == "sage_black"
    path.write_text(
        "site,date,latitude,longitude,fuel,percent\n"
        "fixture,2010-02-03,91,-118,chamise,93\n"
    )
    with pytest.raises(ValueError):
        list(parse_public("dryad_field", path))


def test_pbo_retains_flags_and_requires_explicit_mapping(tmp_path):
    path = tmp_path / "zzzz_v1.csv"
    path.write_text(
        "Synthetic\nFixture\nzzzz\n    34.000000, 242.000000, 0.\n\n"
        "Date,DOY,VegQual,NMRI\n2011-01-01,1,A,0.2\n"
        "2011-01-02,2,B,0.3\n2011-01-03,3,B,NaN\n"
    )
    assert not next(parse_public("pbo_h2o", path))["quality"]
    first, second = parse_public("pbo_h2o", path, good_flags=["A"])
    assert first["lon"] == -118 and first["site_id"] == "zzzz"
    assert first["quality"] and not second["quality"]
    assert second["metadata"]["veg_quality"] == "B"


def test_zenodo_aggregate_is_ineligible_for_daily_matching(tmp_path):
    path = tmp_path / "fixture.nc"
    with netCDF4.Dataset(path, "w") as ds:
        ds.createDimension("n", 2)
        ds.createDimension("pair", 2)
        ds.createDimension("metric", 4)
        ds.createVariable("NMRI_Mat_Mean", "f8", ("n",))[:] = [0.2, np.nan]
        ds.createVariable("latlon_Mat", "f8", ("n", "pair"))[:] = [
            [34, -118],
            [35, -120],
        ]
        ds.createVariable("corr_VOD_L_Mat", "f8", ("pair", "n", "metric"))[0, 0, 0] = (
            0.17
        )
    (row,) = parse_public("zenodo_nmri", path)
    assert row["value"] == 0.2 and not row["quality"]
    assert row["metadata"]["precision"] == "period"
    assert row["metadata"]["published_raw_l_band_vod_correlation"] == 0.17
    json.dumps(row["metadata"], allow_nan=False)


def test_pbo_release_25_header_and_timestamp(tmp_path):
    path = tmp_path / "zzzz_v1.csv"
    path.write_text(
        "# Synthetic\n# Fixture\n# zzzz\n# 34.0 242.0 12.3 (Lat Lon Ht(m))\n"
        "# Release_version = 2.5\n"
        "# Date,raw_MP1rms (unit=m),clean_MP1rms(unit=m),Vegetation_QualFlg(valid=1),Veg_NMRI(unit=normalized)\n"
        "2011-01-01T12:00:00Z,0.3,,1,0.12, \n"
        "2011-01-02T12:00:00Z,0.4,,0,0.14, \n"
        "2011-01-03T12:00:00Z,,,0,, \n"
    )
    first, second = parse_public("pbo_h2o", path)
    assert first["quality"] and not second["quality"]
    assert first["time"].hour == 12 and first["lon"] == -118
    assert first["metadata"]["raw_mp1rms_m"] == 0.3
    assert first["metadata"]["release"] == "2.5"
    with pytest.raises(ValueError, match="valid=1"):
        list(parse_public("pbo_h2o", path, good_flags=["0"]))


def test_model_slices_by_date_and_box_preserving_uncertainty(tmp_path):
    path = tmp_path / "model.nc"
    with netCDF4.Dataset(path, "w") as ds:
        dims = ("latitude", "time", "longitude")
        for name, values in zip(dims, ([34, 35], [0, 14], [-120, -119]), strict=True):
            ds.createDimension(name, 2)
            ds.createVariable(name, "f8", (name,))[:] = values
        ds["time"].units = "days since 1990-01-01"
        for fuel in ("chamise", "chamise_old_growth", "sage_black", "ceanothus_bigpod"):
            ds.createVariable(fuel, "f8", dims)[:] = np.arange(8).reshape(2, 2, 2)
            ds.createVariable(fuel + "_uncertainty", "f8", dims)[:] = 1.5
        ds["chamise"][1, 1, 0] = np.nan
    rows = list(
        parse_public(
            "dryad_model",
            path,
            bbox=[-120, 35, -120, 35],
            start="1990-01-15",
            end="1990-01-15",
        )
    )
    assert len(rows) == 3
    assert all(row["value"] == 6 and row["uncertainty"] == 1.5 for row in rows)
    assert rows[0]["metadata"]["kind"] == "model"


def test_archive_tokens_and_pinned_hashes(tmp_path, monkeypatch):
    monkeypatch.delenv("DRYAD_TOKEN", raising=False)
    with pytest.raises(ValueError, match="DRYAD_TOKEN"):
        fetch_public("dryad_field", tmp_path)
    cache = tmp_path / "lfmc_observations.csv"
    cache.write_bytes(b"invalid")
    with pytest.raises(ValueError, match="verification"):
        fetch_public("dryad_field", tmp_path)
    assert cache.read_bytes() == b"invalid"
