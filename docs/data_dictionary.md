# Data dictionary

| Quantity | Convention |
| --- | --- |
| time | ISO 8601 instant with explicit zone, stored in UTC. Date-only and period products retain their source resolution. |
| lat, lon | WGS84 (`EPSG:4326`) decimal degrees in [−90,90] and [−180,180]; spatial and time-series endpoints return `"crs": "EPSG:4326"` |
| firmware, antenna | Optional receiver firmware version and antenna configuration recorded on device registration (`devices.configuration`) |
| constellation, prn, signal, frequency_hz | System, positive satellite ID, signal code and carrier in Hz |
| cn0_dbhz | Carrier to noise density ratio in dB-Hz. Preserve vendor SNR semantics separately. |
| elevation, azimuth | Degrees above horizon and clockwise from north, azimuth in [0,360) |
| raw_db, corrected_db, b0, frame | Signed reference minus test, residual and corrections in dB |
| amplitude_vv, phase_deg | Fitted reflected oscillation amplitude in linear voltage ratio and phase in degrees |
| NMRI | Source-defined normalized microwave reflection index with original quality flags |
| fresh_g, dry_g | Sample masses in grams |
| LFMC | Percent of oven-dry mass. Values above 100 are possible. |
| uncertainty | Absolute uncertainty in native units, including percentage points for LFMC |
| footprint_m | Spatial support radius in metres |
| quality | Eligibility for analysis, separate from source-specific quality codes |
| source, mode | Named provider and acquisition or product category |
| checksum | SHA-256 of original bytes |
| valid_count | Number of quality-passing records in a time-series API response page |
| antenna_location | Operator-declared vehicle antenna placement recorded on session summaries (null when unspecified) |
| matched_count | Number of eligible matched records in this analysis revision |

Missing values use null. Retain original metadata, units and timestamp precision in the source archive. See [data handling](../data/README.md).
