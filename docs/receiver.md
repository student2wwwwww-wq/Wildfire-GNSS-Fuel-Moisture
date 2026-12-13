# Receiver formats and fixed-site reflectometry

## Passive UM980 import

Archive each receiver's complete input stream and the configuration used to produce it. The API accepts a batch with `files` containing `role` (`reference` or `test`), `format`, `content_b64` and optional `geometry_b64`. Base64-encode original bytes, including terminators. Keep the role associated with the hardware serial in the experiment log. These adapters issue no serial commands.

| Format | Supported input and interpretation |
| --- | --- |
| `csv`, `jsonl` | A UTF-8 header and rows or one JSON object per line. Required fields are `time` with UTC offset, `constellation`, `prn`, `signal`, `frequency_hz`, `cn0_dbhz`, `elevation` and `azimuth` in degrees. Optional fields are `quality` (true or false) and `metadata` (JSON object). The logger export layout still needs verification against the actual Pi. |
| `obsvma` | Complete checksummed lines. GPS/FINE time uses GPS week and milliseconds minus the header's leap seconds. GPS L1 C/A uses status system and signal codes zero, GPS PRNs 1–32, and C/N₀ divided by 100. |
| `obsvmb` | Little-endian message 12 frames with 24-byte headers, counted 40-byte observations and CRC32. Supply `binary_gps_fine` as the receiver-verified pair of numeric GPST and FINE codes. The reference table lists the two fields without numeric mappings. Confirm them against the actual firmware before use. |
| `rtcm3` | CRC-checked GPS MSM4–7 messages 1074–1077. Extract GPS 1C cells from scaled DF403 or DF408 via pyrtcm. Supply `gps_week` and `gps_utc_offset_s` for the observation date. Split files at GPS week, station and UTC offset boundaries. |

SATELLITEA lines can be interleaved with OBSVMA or supplied as `geometry_b64` for any native stream. The library also decodes standalone geometry via `parse_receiver(data, "satellitea")`. Pair by exact UTC epoch and GPS PRN within the same receiver. Missing geometry leaves angles null and adds a QC reason. Unhealthy satellites, invisible satellites or incomplete almanacs invalidate geometry. The native profile filters other signals and constellations. Archive their bytes for future decoders. The CSV and JSONL paths accept explicitly labeled signals. A parser maximum of 80 dB-Hz is an engineering QC limit.

The manufacturer's OBSVMA example was decoded with its recorded CRC, including PRN 26 at 42.70 dB-Hz. Hardware replay is pending. The unit tests use synthetic messages. See Unicore tables 7-49, 7-50, 7-52, 7-53, 7-55 and 7-114 plus Appendix 1, and the RTCM library documentation. [Unicore N4 manual](https://en.unicore.com/uploads/file/20241219/Unicore_Reference_Commands_Manual_For_N4_High_Precision_Products_V2_EN_R1.4.pdf) · [pyrtcm](https://github.com/semuconsulting/pyrtcm)

## NASA CDDIS and optional gnssrefl workflow

From the repository root, use the catalog client to list candidate files. Omit the station filter to include daily navigation products from other stations.

```sh
python -m scripts.rinex discover 2025-01-01 --station YATE
python -m scripts.rinex download 2025-01-01 --station YATE
python -m scripts.rinex inspect data/raw/cddis/yate0010.25o.gz
```

NASA CMR returned YATE compact and standard observation records for that date. The download command prompts privately for Earthdata credentials, verifies gzip integrity and stores the CMR identifier, source, retrieval time, checksum and original under `data/raw/cddis/`. The 2026-12-12 Earthdata request returned HTTP 401. YATE signal availability remains unresolved. Discovery also covers GPS broadcast ephemerides. A station-specific navigation file may be absent. [CMR search](https://cmr.earthdata.nasa.gov/search/granules.json) · [Earthdata Python access](https://urs.earthdata.nasa.gov/documentation/for_users/data_access/python)

The independently downloaded [EarthScope P515 file](https://data.earthscope.org/archive/gnss/rinex/obs/2016/180/p5151800.16d.Z) for day 180 of 2016 declares RINEX 2.11 GPS S1 and S2 observations at 15-second intervals. Its status is CHECK_ARCS. Actual arc suitability requires geometry and valid samples after conversion.

Inspect plain or gzip-wrapped RINEX and Hatanaka headers for version, marker, interval, ECEF coordinates, file checksum and per-system signal strength observables. Externally decompress historical Unix .Z files first and keep both copies. `CHECK_ARCS` requires checking actual samples after orbit-assisted conversion. A separate inspection of GeoRinex's public P433 RINEX 3.03 test file found a 15-second interval and GPS S1C, S1W, S2W, S2L and S5Q declarations. That fixture is independent of the CDDIS download check. [GeoRinex sample](https://github.com/geospace-code/georinex/blob/main/src/georinex/tests/data/P43300USA_R_20190012056_17M_15S_MO.crx)

Use a separate supported Linux environment with the backend dependencies and optional `gnssrefl==4.3.1`. Follow the package setup for executables and orbit access. Set `REFL_CODE` to a fresh writable processing workspace, `ORBITS` to the orbit cache and `EXE` to the tools directory. Preserve orbit products and hashes alongside the conversion manifest. The wrapper invokes `rinex2snr -input_file` for RINEX 2.11 or 3, requires exactly one new snr66 output, and records input and output SHA-256 hashes and the package version. The external converter was not run on this Windows host. [Translator](https://gnssrefl.readthedocs.io/en/latest/pages/rinex2snr.html) · [SNR format](https://gnssrefl.readthedocs.io/en/latest/pages/file_structure.html)

```sh
python -m scripts.rinex convert "$RINEX_FILE"
python -m scripts.rinex arc "$SNR_FILE" --gps-day "$GPS_DAY" --gps-utc-offset-s "$OFFSET" \
  --prn "$PRN" --start-s "$START" --end-s "$END" --height-m "$HEIGHT" --mask "$AZ_MIN" "$AZ_MAX" --stationary
```

Select one rising or setting segment. The SNR reader uses GPS day (YYYY-MM-DD), GPS seconds of day in a half-open interval and column 7 for L1. Supply the applicable GPS minus UTC offset. A zero SNR is treated as absent. SNR files identify the band but can lose the original tracking code. Preserve the RINEX and station logs.

## Single-arc estimator

`planar-ls-v1` uses the flat-reflector interference model. With x = sin(elevation) and wavelength λ = c / f, fit a quadratic direct term plus A cos(4πHx/λ + φ) to 10^(C/N₀ / 20). The least-squares search solves jointly for the direct trend and cosine and sine coefficients at each candidate H, then refines the best interior minimum. Report H in metres, A in relative voltage units, and phase φ in degrees at x = 0. These are exploratory reflection metrics. The API accepts fixed-site observations only. Keep NMRI and paired attenuation in separate pipelines. [Roesler and Larson, 2018](https://doi.org/10.1007/s10291-018-0744-8)

The following choices require site validation. Use a surveyed phase-centre height above the reflecting plane, a fixed antenna, and an azimuth sector measured clockwise from north. Sectors wrap across north if the lower bound exceeds the upper bound. Retain quality-passing observations from 5° through 30°, at least 30 samples spanning 5° or more, with strictly increasing times, gaps up to 90 s and monotonic elevation. Search within 50–150% of antenna height, requiring at least two cycles and at most half a cycle between adjacent samples. Reject boundary peaks, rank deficiency and amplitudes no larger than residual RMS. Check terrain, surface stability, multipath and repeatability before physical interpretation.
