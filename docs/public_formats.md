# Public LFMC and NMRI products

## Fetch and inspect

Run these commands at the repository root in the backend environment. The utility checks the source file and prints one normalized record, the record and quality counts, and the local SHA-256 digest. It caches source bytes in `data/raw/public/`. Use the backend import workflow for database writes.

```sh
python -m scripts.public_data zenodo_nmri
python -m scripts.public_data dryad_field
python -m scripts.public_data dryad_model --bbox -119.90 34.40 -119.80 34.50 --start 2010-01-01 --end 2010-01-15
python -m scripts.public_data pbo_h2o --site-id av38
```

Use a process environment variable for `DRYAD_TOKEN` or `EARTHSCOPE_TOKEN` for the respective archive. The terminal utility reads environment variables directly. Use `--file PATH` to inspect a local export. This option bypasses archive verification and the displayed checksum identifies only the local copy. Automatic downloads verify pinned SHA-256 digests for Zenodo and Dryad. EarthScope site files use authenticated HTTPS and require local checksum tracking. Cache entries are reused. A conflicting file or digest requires review before retrying in a fresh location. [Dryad API access](https://github.com/datadryad/dryad-app/blob/main/documentation/apis/api_accounts.md) · [EarthScope access](https://docs.earthscope.org/cli/http-examples)

## Varga and Jones, 2026

Dryad version 3 contains historical data. The field reader expects `site,date,latitude,longitude,fuel,percent` and accepts the four target fuel types. It preserves original fuel labels and CSV row numbers. Date-only labels use UTC midnight as a storage convention with `precision=day`. Time-of-day is unknown. Preserve this precision when matching. The values are already expressed in dry-basis percentage. [Dryad data and README](https://datadryad.org/dataset/doi%3A10.5061/dryad.rjdfn2zkw) · [File checksums](https://datadryad.org/api/v2/versions/418509/files)

The 2.43 GB NetCDF provides 1 km predictions on the 1st and 15th of the month. Select small subsets using inclusive WGS84 west, south, east and north bounds and inclusive ISO calendar dates. The reader decodes CF times, slices the latitude and longitude axes, and skips missing predictions. Each output includes a grid index, the original uncertainty field when present, and one of `chamise`, `chamise_old_growth`, `sage_black`, or `ceanothus_bigpod`. It uses the bias-corrected new-growth chamise prediction. Keep the original file for the alternate uncorrected variable. Use the published uncertainty as provided. Calibration to a confidence interval would require additional evidence. [Author code](https://github.com/kcvarga7/sba_lfm_1987-2019) · [Study](https://doi.org/10.1038/s41597-026-06794-3)

On 2026-12-12 the authenticated v3 downloads passed both published checksums. The historical import included 6,404 chamise, 1,426 old-growth chamise, 1,247 black sage and 580 bigpod ceanothus samples. Five of 28 station names had multiple locations. The database preserves each distinct coordinate pair with the original station label in metadata. The model example above selected 712 values across the four fuels. The archive retains the full NetCDF for other selections.

## EarthScope PBO H2O

The reader preserves daily timestamps and NMRI as published. East longitude above 180° converts to signed WGS84. Blank and NaN measurements are skipped. Release 2.5 declares `Vegetation_QualFlg(valid=1)` beside `Veg_NMRI`. The reader honors that declaration and retains the flag, release and available raw and clean MP1rms values. Other layouts require an explicit verified flag mapping. [PBO H2O documentation](https://www.unavco.org/data/gps-gnss/derived-products/pbo-h2o/documentation/documentation.html) · [Station archive](https://data.earthscope.org/archive/gnss/products/ucb_h2o/by_site/)

The authenticated regional sample now contains 42,458 populated daily values across 13 stations: CTDM, HVYS, P514, P515, P516, P522, P523, P525, P526, P528, TJRN, TOST and USLO. Files for P505, P506, P508, P511, P517, P518 and P520 had empty NMRI columns, and ten UNAVCO mountain stations within 5 km of Dryad field sites (`lomp`, `cirx`, `bbdm`, `rock`, `csst`, `rsvy`, `p519`, `spk1`, `ozst`, `cbhs`) have no PBO H2O file in the archive. The closest imported PBO and Dryad field pair is `pbo_h2o:ctdm` to `dryad_field:bitter_canyon_castaic` at 1,869.96 m (~1.87 km) by PostGIS geography distance. All 52 station-by-species comparisons therefore lack matches at the strict 1 km default limit; an explicit exploratory query at 2 km (`allow_unknown=true`) yields 245 matched Chamise days (see [handoff report](handoff_report.md)).

## Feldman et al., 2026

The Zenodo V13 NetCDF and analysis script were retrieved and their MD5 digests matched the deposit on 2026-12-12. The file has 617 slots, 281 finite station means and 272 finite L-band VOD correlations at `corr_VOD_L_Mat[0,:,0]`. The script forms the 2015–2017 mean from day-of-year means. The reader preserves each finite mean, coordinates, original zero-based index and associated raw L-band VOD correlation when available. The paper’s site count alone is insufficient to establish the exact selection criterion. The station key `zenodo-<index>` identifies an array row. The period start serves as an indexing date. Every aggregate carries `precision=period`, the end date and a false eligibility flag to exclude it from daily LFMC analyses. Daily NMRI requires the original PBO H2O files.

This project uses data and the processing description deposited by Feldman et al. Cite their article and acknowledge the Zenodo deposit when publishing results. [Biogeosciences 23, 8159–8181, published 11 November 2026](https://doi.org/10.5194/bg-23-8159-2026) · [Dataset, analysis script and attribution terms](https://doi.org/10.5281/zenodo.23655671)
