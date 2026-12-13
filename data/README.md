# Research data guide

The layout below describes field staging. The running API stores exact upload bodies and downloaded products in `data/raw/sha256/<digest>`. The receipt in `ingestion_batches` records the checksum, producer, parser version and arrival time. For receiver file batches, decode `files[].content_b64` and optional `geometry_b64` to recover the original bytes. Decoded records and derived measurements live in separate database tables. Source downloads are cached under `data/raw/public/`. A Pi keeps pending JSON uploads and acknowledgement files under `data/raw/outbox/`. Docker uses a private named volume for the archive.

## Storage layout

```text
data/
  raw/<experiment_id>/<session_id>/
    metadata.json             Capture and experiment metadata
    um980.log                 Example filename for text receiver output
    um980.bin                 Example filename for binary receiver output
  processed/<experiment_id>/<run_id>/
    metadata.json             Input references and processing provenance
    cn0.csv                   Example normalized C/N₀ observations
```

Environmental observations and field LFMC measurements belong under `raw/<experiment_id>/` with their source files and collection metadata. Use stable experiment, session, site, and sample IDs to link records across sources. Git ignores the root `data/raw/` and `data/processed/` directories. Keep small, shareable, synthetic or appropriately de-identified input and expected-output samples in `tests/fixtures/`, with enough metadata to replay them.

## Receiver capture and timestamps

Keep the original UM980 output byte-for-byte in the format emitted by the receiver. Use the filename and metadata to distinguish the configured text or binary format, and record the exact receiver messages enabled for the session. Put decoded or filtered records in `processed/` and retain the original capture for replay.

Store normalized observation times as ISO 8601 UTC timestamps with a `Z` suffix. Retain the original timestamp and its recorded time system, such as GNSS time or UTC, and document any conversion. Record host receipt time separately when collected, with the clock source for each timestamp. If a receiver timestamp is missing or ambiguous, flag it and record any fallback and its source.

The initial processed C/N₀ table can use one row per timestamp, receiver, satellite, and signal. Include the UTC timestamp, receiver ID, constellation, satellite ID, signal identifier, C/N₀ in dB-Hz, and a quality flag. Keep missing C/N₀ values distinct from zero. Record units, timestamps, site and sample identifiers, and measurement methods for environmental and field observations.

## Capture metadata

Store a UTF-8 `metadata.json` alongside each capture. Include the following information when it applies, and mark missing details explicitly.

| Field group | What to record |
| --- | --- |
| Experiment | Experiment, session, and site IDs, collection objective, protocol version, and field conditions or deviations relevant to the measurements |
| Timing | Start and end times in UTC, original time system, clock source, and known clock offsets or synchronization issues |
| Receiver configuration | Receiver model and ID, firmware version, antenna and site setup, enabled messages and constellations, logging interval, and connection settings that affect the capture. Save the configuration export when available. |
| Files | Capture filenames, format and message types, and SHA-256 checksum for each captured file |
| Related measurements | Environmental data source and measurement units, plus field LFMC sampling times, methods, and site or sample IDs for matching observations |

## Processing metadata

Write a `metadata.json` for each run. Record the run ID and UTC execution time, input paths or dataset IDs and SHA-256 checksums, processing code version or Git revision, and the configuration and parameters used. Preserve a snapshot of the code if the run uses local changes. Include dependency versions when applicable, data format or schema version, and the random seed when the method uses one. For LFMC analyses, record the model or method version, calibration inputs, and the field measurements used for evaluation.
