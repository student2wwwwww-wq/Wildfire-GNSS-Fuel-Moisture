# Database design

Use PostgreSQL with PostGIS and timezone-aware UTC instants. Site locations use WGS84 longitude then latitude for indexed geospatial searches. The migration is authoritative. SQLite supports isolated local tests.

| Relation | Grain and joins |
| --- | --- |
| sites | Stable site ID, location and ecological metadata |
| research_experiments | One protocol and configuration per experiment |
| devices | One logger or gateway, referencing site and experiment, token digest only |
| vehicle_profiles | One capability and opt-in record per vehicle device |
| observation_sessions | Device session, motion state, time bounds and quality summary |
| data_sources | Source identity, mode and attribution |
| ingestion_batches | One receipt per producer and batch key, archive digest, parser and status |
| processing_runs | Versioned execution and parameters linked to receipt |
| quality_control_records | Receipt-level or record-level diagnostic |
| gnss_raw_observations | One normalized receiver, epoch, satellite, signal and frequency, linked to original receipt |
| gnss_t_measurements | One pair of raw observation IDs, geometry and calibrated differences |
| gnss_ir_observations | One fixed arc and derived reflection parameters |
| nmri_measurements | Attributed index with source time precision and QC |
| lfmc_samples | One observed sample, masses where supplied, protocol, replicate and species |
| lfmc_model_outputs | Historical modeled estimate by site, time and product |
| vehicle_observations | Restricted session observations, capability-specific measurements |
| crowdsourcing_windows | Window bounds and reconstruction features for an experiment |
| correlation_results | Immutable analysis revision, policy, counts and matched IDs |
| fire_events | Source event and update time, coordinates, optional perimeter and quality |
| events | Ordered transactional change notifications for replay |

Use foreign keys for ownership and lineage. Index time, source, device, site, satellite and species. Use GiST for WGS84 points. Large files stay outside the database. Back up the checksum-addressed originals along with receipts and versioned runs.
