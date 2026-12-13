# Source registry

Access checks on 2026-12-12 distinguish metadata availability from verified files. Store original files under the ignored archive. Preserve citations, license terms and retrieval dates with exported results.

| ID | Origin and access |
| --- | --- |
| um980 | Paired research logger. [Unicore N4 reference](https://en.unicore.com/uploads/file/20241219/Unicore_Reference_Commands_Manual_For_N4_High_Precision_Products_V2_EN_R1.4.pdf). Actual receiver configuration and serial logs pending. |
| field | Researcher's field measurements with explicit sampling method and material class |
| fixed_ir | Stationary GNSS signal arcs. [gnssrefl](https://gnssrefl.readthedocs.io/en/latest/pages/file_structure.html) |
| pbo_h2o | [PBO H2O documentation](https://www.unavco.org/data/gps-gnss/derived-products/pbo-h2o/documentation/documentation.html), [site archive](https://data.earthscope.org/archive/gnss/products/ucb_h2o/by_site/). Authenticated retrieval verified across 13 regional stations (42,458 daily NMRI rows; closest to Dryad LFMC is `ctdm` at 1.87 km). |
| earthscope_rinex | [P515 compact GNSS file](https://data.earthscope.org/archive/gnss/rinex/obs/2016/180/p5151800.16d.Z). EarthScope archive header verified independently of CDDIS. |
| zenodo_nmri | [Feldman et al. deposit](https://doi.org/10.5281/zenodo.23655671). Cite and acknowledge [the publication](https://bg.copernicus.org/articles/23/8159/2026/). Downloaded NetCDF contains 2015–2017 means. Exclude these from daily matching. The published 272-site subset needs explicit selection. |
| nasa_cddis | [CDDIS ground GNSS](https://cddis.nasa.gov/Data_and_Derived_Products/GNSS/). NASA CMR granule discovery (`cmr.earthdata.nasa.gov`) returned HTTP 200; direct CDDIS endpoint returned HTTP 403/401 without Earthdata Login authorization. Requires authorized access and per-file SNR checks. |
| nasa_cygnss | [NASA CYGNSS](https://science.nasa.gov/mission/cygnss/) spaceborne GNSS-R. Separate catalog entry pending product selection. |
| dryad_field, dryad_model | [Varga & Jones](https://doi.org/10.5061/dryad.rjdfn2zkw), [version files](https://datadryad.org/api/v2/versions/418509/files). Authenticated downloads of the field CSV and 1987–2019 model NetCDF passed published SHA-256 checks. |
| firms | [NASA FIRMS area API](https://firms.modaps.eosdis.nasa.gov/api/area), active fire detections. Authenticated retrieval verified (`HTTP 200` on `VIIRS_NOAA20_NRT` with `FIRMS_MAP_KEY`; default `day_range=2` imported 138 hotspots through `2026-12-12T21:38:00Z`). |
| calfire | [California incidents](https://www.fire.ca.gov/incidents/). [JSON feed](https://incidents.fire.ca.gov/umbraco/api/IncidentApi/List?inactive=true) returned HTTP 200 (545 wildfire records validated on 2026-12-12). |
| vehicle | Consenting gateway. OEM access pending. |
| simulation | Synthetic visits, excluded from scientific measurements |

NAMRL remains unverified pending an official identifier. No Figshare record was specified. See [file formats and attribution](public_formats.md).
