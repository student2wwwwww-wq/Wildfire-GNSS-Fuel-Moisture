# Hackathon demo and long-term research acceptance criteria

The regression counts below apply to the local database snapshot from 2026-12-12. Record software tests, historical data replication and field validation separately.

| Priority | Scope | Current evidence | Long-term acceptance criteria |
|---|---|---|---|
| P0 | 24-hour MVP | Interactive map, historical correlations and synthetic fleet simulations. UM980 integration is planned. | Verify field collection, calibration, continuous operation and independent validation separately. |
| P0 | Vehicle capabilities | `app/vehicle.py` classifies documented interfaces and fields. PVT_ONLY rejects satellite observations. | Record model, year, interface documentation, raw samples and evidence of stationary operation. Keep unknown interfaces UNSUPPORTED. |
| P0 | Raw records | `app/archive.py` archives and verifies SHA-256 digests. Batches link to processing runs. | Use real dual-receiver captures to check offline recovery, duplicate handling, retention after parser errors, UTC offsets and byte-for-byte replay. |
| P0 | Signal processing | `app/transmission.py` subtracts the test signal and both corrections from the reference. `app/reflectometry.py` independently checks stationarity and reflection geometry. | Calibrate both receivers under open sky and with an empty frame. Verify reflections on independent fixed-station arcs. |
| P1 | LFMC matching | `app/research.py` screens locations and `app/analysis.py` matches days. | Hold out independent sites and years. Report temporal autocorrelation, seasonality and spatial representativeness. |
| P1 | Update cadence | `scripts/scheduler.py` can poll fire sources every 60 minutes by default. Compose defines only db and api. | Track observation, publication, last successful sync and failures per source. Test scheduler restart recovery and update historical archives by version. |
| P1 | Traceability | Matches carry both record IDs. Import-triggered versions and interactive queries are separate. | Retain filters, matched IDs, file hashes, parser and processing versions, timestamps and summaries for each cited result. Verify by independent replay. |

## Historical correlation regression check

Select PBO H2O station `pbo_h2o:ctdm` and Dryad living `chamise`. Keep the time tolerance at ±24 hours. Change distance and unknown metadata settings separately, then click **Evaluate** after each change.

| Radius | Allow unknown metadata | Matched days | Expected result |
|---|---|---:|---|
| 1 km | No | 0 | Strict default, no coefficients or charts |
| 1 km | Yes | 0 | Distance criterion fails |
| 2 km | No | 0 | Metadata criterion fails |
| 2 km | Yes | 245 | Exploratory mode, 245 scatter points and two time series |

The closest pair is about 1.87 km apart. The exploratory comparison gives Pearson r = 0.664, Spearman ρ = 0.618 and calendar-month-centered r = 0.351. The last matched day is 2017-09-21. These historical results cannot establish current LFMC, field calibration accuracy or wildfire prediction performance.

`GET /api/v1/analysis/nmri-lfmc` computes results on demand. The versions endpoint does not guarantee archival of every exploratory query. For an audit, trace `indicator_ids` and `sample_ids` in `matches` to the measurement tables, then use `batch` and `run` to locate the ingestion batch and processing version.
