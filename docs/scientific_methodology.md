# Scientific protocol

## Paired transmissometry

Two UM980s share a Pi 4B and identical 43 × 50 mm RHCP helical antennas. Keep the reference in open sky and put the test antenna behind vegetation. The primary channel is GPS L1 C/A at 1,575,420,000 Hz. Preserve both receivers' original time systems, configuration exports, positions, antenna orientations and any clock correction. Normalize explicitly zoned times to UTC. Group by experiment, site, acquisition mode, constellation, PRN, signal and carrier frequency. Only pair unused reference and test observations within the configured synchronization tolerance. A close timestamp alone is insufficient.

For each match compute A_raw = C/N₀_reference − C/N₀_test. Both input values are in dB-Hz, so the difference is in dB. Positive values indicate lower C/N₀ at the test receiver. Estimate b0 from the open-sky reference-minus-test difference. Estimate b_frame in azimuth and elevation cells with an empty frame after removing b0. Apply A_corrected = A_raw − b0 − b_frame in dB. Preserve negative results. Report missing calibration (`NO_CALIBRATION`), uncalibrated channel (`UNCALIBRATED_CHANNEL`), missing geometry (`MISSING_GEOMETRY`), invalid geometry (`INVALID_GEOMETRY`), and missing or overlapping frame coverage (`MISSING_OR_AMBIGUOUS_FRAME`) explicitly, and exclude uncorrected points from reconstruction and correlations. Record the calibration ID and parameters. No calibration measurements were supplied.

## Reflection and moisture

Use stable antenna geometry and one rising or setting satellite arc at a time. Inspect sampling, elevation sweep, azimuth masks and signal identity before fitting oscillations. Retain arc amplitude, phase convention and reflector height with the method version. See [receiver notes](receiver.md). Only attributed published NMRI values enter the index series. A reflection amplitude, vehicle position or transmission loss cannot substitute for NMRI.

Calculate dry-basis moisture percent as 100 × (fresh_g − dry_g) / dry_g with positive dry mass and fresh mass at least as large. Record collection protocol and replicates. Only living foliage observations qualify as LFMC ground truth. Keep post-harvest material and model predictions separate. If the Chamise 79% LFMC literature value is referenced in downstream analyses, treat it strictly as a region- and species-specific research reference for Southern California chaparral, never as a universal wildfire-danger or ignition threshold.

## Inference

Require a recorded matching policy, quality, location, date, species, site conditions, vegetation, uncertainty and footprints. Preserve source and pair identifiers. Use separate analyses for published NMRI and calibrated transmission. Track valid pair count, latest measurement and latest eligible field data. Treat correlations as exploratory. Inspect seasonality, lags and anomaly results independently. A new GNSS reading alone supplies no new ground truth. Return INSUFFICIENT_MATCHED_OBSERVATIONS when estimation is unsupported. See [analysis details](analysis.md) for thresholds and statistical limitations.

Reconstruct a corrected midday GNSS indicator in dB from 5, 10 and 20 minute windows. Evaluate held-out dates against fixed-sector and geometry-corrected baselines. Simulated spatial coverage describes a sampling experiment only.
