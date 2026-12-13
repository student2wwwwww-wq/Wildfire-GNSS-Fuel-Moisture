# Analysis protocol

## Matching field LFMC

Use `app.analysis.correlate` for one indicator, one site or study area and one field species at a time. Supply either calibrated GNSS-T in dB or published NMRI. The response variable is living foliage LFMC in percent of dry mass. Exclude post-harvest samples, simulations, modeled LFMC and fire context. Keep the origin and acquisition mode of each series intact. Review product periods and time resolution before pairing daily or coarser products with field measurements. A date label alone gives no evidence of the acquisition hour.

The defaults below are configurable research choices. Validate them against the site and protocol before interpreting results. Save the returned policy and match IDs with every analysis revision.

| MatchPolicy field | Default | Criterion |
| --- | --- | --- |
| max_distance_m | 1000 | Maximum center distance by haversine with a 6,371 km sphere, using WGS84 latitude and longitude. Known footprint disks must also overlap. |
| max_hours | 24 | Maximum absolute time difference after shifting for the requested lag. |
| indicator_sources, lfmc_sources | null | Optional lists of allowed source IDs on each side. Null permits every source supplied by the caller. |
| max_indicator_uncertainty, max_lfmc_uncertainty | null | Optional inclusive upper bounds, in indicator units and LFMC percentage points respectively. A configured bound requires a reported uncertainty. |
| allow_unknown | false | Require species, vegetation, site conditions, footprint radius and uncertainty on both sides. Explicit opt-in tolerates omissions. Known species, vegetation and condition labels must match ignoring case. Both quality flags must pass. |
| min_pairs | 5 | Minimum number of matched day pairs per estimate, configurable from 4. |
| lag_days | −7 and +7 | Re-run matching at each offset. Positive lag means the indicator precedes the field measurement. |

Screen each candidate pair before aggregation. Rank candidate pairs of UTC days by smallest timing residual, then distance and dates. Greedily accept a day pair only if both days are unused in their respective series. Calendar-day matching can yield fewer pairs than a global optimization. Average eligible unique observations on each side using equal weight per source and record ID. This prevents many satellites or field replicates on one day from inflating the sample count. Uncertainty bounds act as filters. Uncertainty is not propagated into regression errors.

`latest_timestamp` reports the newest supplied measurement, including unmatched data. `latest_matched_sample` reports the newest field measurement in a zero-lag match. `matched_count` counts daily pairs. Too few pairs or a constant series returns `INSUFFICIENT_MATCHED_OBSERVATIONS`.

## Reading statistics

- Pearson's r includes a two-sided p-value and a 95% Fisher interval. Spearman's rank statistic uses a two-sided pairing permutation test up to 500 pairs with at most 1,999 resamples and seed 42. Larger sets use the asymptotic p-value. [Pearson](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.pearsonr.html), [Spearman](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.spearmanr.html), [permutations](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.permutation_test.html)
- Regress field LFMC on the indicator with ordinary least squares and an intercept. R², MAE and RMSE summarize in-sample fit. MAE and RMSE are in LFMC percentage points. [Linear regression](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.linregress.html)
- Seasonal estimates partition observations by UTC field date into DJF, MAM, JJA and SON. Daily anomalies subtract each variable's own mean for the calendar month across years. Only months with at least three pairs contribute. These anomalies describe within-month variation relative to the matched sample.
- Temporal autocorrelation, monthly centering and multiple lag comparisons can invalidate nominal inference. Treat p-values and intervals as exploratory. Reserve independent seasons and sites for validation before interpreting any LFMC prediction.

## Short-window reconstruction

Run `app.crowd.evaluate(signals, Experiment(minutes=10))` on a single calibrated, fixed-site experiment and signal channel. Repeat with 5 and 20 minutes. `windows(signals, minutes)` also returns incomplete windows with flags. Use a constellation plus PRN as the satellite ID. Duplicate readings at the same instant for a satellite must agree.

Windows align to UTC clock boundaries. The target averages valid corrected attenuation over the complete midday interval, weighted by observation count. The default interval is 18:00 inclusive to 22:00 exclusive UTC. Set `midday_start_utc` and `midday_end_utc` in whole hours to match the field protocol. Both the interval and each eligible window require at least 75% of 15-second slots occupied by a valid measurement by default (`min_coverage`). At least two distinct satellites must contribute to the window.

The fixed-sector baseline averages raw differentials within the clockwise half-open sector from `sector_start` to `sector_end` (90° to 270° by default). The geometric baseline averages corrected values. The eight-unit, one-hidden-layer MLP uses window means, signal variation, circular azimuth components, elevation, counts, valid rate and coverage. Fit scaling and model weights only on the earlier dates. Hold out the final fraction of dates (`test_fraction` defaults to 0.25, rounded up to complete days). Require at least two training days and one held-out day. Record the seed (default 42). [MLP regressor](https://scikit-learn.org/stable/modules/generated/sklearn.neural_network.MLPRegressor.html), [avoiding leakage](https://scikit-learn.org/stable/common_pitfalls.html)

Report reconstruction MAE and RMSE in dB. Compare all three methods on `common_windows` with sector data. The target includes the short window itself, so the task measures same-day reconstruction. Valid rate divides accepted records by received unique records during the interval. Effective rate divides eligible windows on usable dates by scheduled windows on dates with any midday data. Completely absent dates are outside this denominator.

## Simulated coverage

`simulate(Simulation(...))` places stations on a synthetic grid and samples uniform or center-clustered visits. Set device count, visits per device per day, days, duration, repeat probability, station count, start date and seed per trial. Each device occupies disjoint slots. The repeat probability explicitly revisits its last station. Random selection can also revisit any earlier station. Station coverage counts distinct visited stations divided by available stations. Repeat-visit rate counts returns by the same device to any previously visited station divided by all visits. Every visit carries the SIMULATED label. The grid has no real-world coordinates or measured signal values.
