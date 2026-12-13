# Synthetic Test Fixtures

Every file in this directory is **SYNTHETIC TEST DATA** created solely for automated unit tests, integration tests, and offline API replay.

None of these files represent real field observations, live UM980 captures, real PBO H2O stations, validated LFMC field collections, or actual OEM vehicle telemetry.

| File | Purpose |
| --- | --- |
| `synthetic_um980_reference.csv` | Synthetic GPS L1 C/A reference-receiver epochs at 15 s cadence |
| `synthetic_um980_test.csv` | Synthetic GPS L1 C/A test-receiver epochs paired with the reference file |
| `synthetic_lfmc_sample.json` | Synthetic living-foliage LFMC sample payload (9.0 g fresh, 5.0 g dry -> 80.0%) |
| `synthetic_pbo_h2o_zzzz_v1.csv` | Synthetic Release 2.5 PBO H2O station `zzzz` CSV for NMRI parser verification |
| `synthetic_vehicle_capabilities.json` | Synthetic capability declarations covering `UNSUPPORTED`, `PVT_ONLY`, and `RAW_OBSERVABLES` |
