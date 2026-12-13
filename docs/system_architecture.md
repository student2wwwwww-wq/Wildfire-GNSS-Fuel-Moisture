# Wildfire Prevention After the Headlines

The GNSS Wildfire Intelligence Platform investigates Southern California chaparral water conditions. The first deployment is a single FastAPI service with PostgreSQL/PostGIS, a private file archive and a separate optional scheduler process. Scientific functions accept ordinary typed records so a researcher can replay the same experiment offline. A future client consumes versioned JSON and server-sent events.

```mermaid
flowchart TD
  Pi[Pi 4B / two UM980 feeds] --> Spool[Durable outbox]
  Gateway[Opt-in vehicle gateway] --> Spool
  Spool --> API[Authenticated FastAPI]
  Field[Field samples and fixed arcs] --> API
  Public[Published files and feeds] --> Import[Source adapters]
  API --> Archive[SHA-256 archive]
  Import --> Archive
  Archive --> Validate[Validation and deduplication]
  Validate --> DB[(PostgreSQL / PostGIS)]
  DB --> Pair[Reference and test matching]
  DB --> Arc[Fixed-antenna GNSS-IR]
  DB --> Compare[Field LFMC matching]
  Pair --> Compare
  Pair --> Windows[Short window reconstruction]
  Compare --> Runs[Versioned results and events]
  Arc --> Runs
  Windows --> Runs
```

## Package architecture

`app/` is the single canonical Python package for the backend. No parallel `src/wildfire_gnss/` package is maintained, avoiding duplicate schemas or divergent scientific logic. Domain boundaries remain separated by module so scientific algorithms stay independent of FastAPI routing and the React frontend:

| Logical domain | Canonical module(s) |
| --- | --- |
| Acquisition & receiver decoding | `app/receiver.py`, `app/vehicle.py`, `scripts/gateway.py` |
| Ingestion, archiving & provenance | `app/archive.py`, `app/processing.py`, `app/sources.py`, `scripts/scheduler.py` |
| GNSS-T signal processing | `app/transmission.py` |
| GNSS-IR & RINEX | `app/reflectometry.py`, `scripts/rinex.py` |
| LFMC & public NMRI products | `app/public_data.py`, `scripts/public_data.py` |
| Crowdsourcing windows, MLP & simulation | `app/crowd.py` |
| Spatial-temporal matching & correlation | `app/analysis.py`, `app/research.py` |
| API & validation | `app/main.py`, `app/schemas.py`, `app/config.py` |
| Database & migrations | `app/db.py`, `migrations/` |

## Write boundary

Register a device with a pseudonymous ID, experiment, site and authorized instrument role. The Pi clock must be synchronized and the configured receiver time system documented. Submit complete epoch groups at approximately 15 s cadence. The gateway retains files through network failures. Authenticate before archiving. Use content-addressed create-only storage, then a database receipt independent of derived writes. Retry the same payload after failure. Reject reuse of a batch identifier with different input. Scientific duplicates must not multiply counts. Serialize contending writers for a small deployment and commit results and update events together. Preserve failed inputs and report QC.

## Trust and operation

Expose HTTPS through a trusted TLS terminator. Restrict database and raw file access to service operators. Keep device credentials separate from administrative reads. Never expose private raw vehicle records in public summaries. Run one scheduler per deployment. Back up the database and archive together and verify digests on restoration. A production archive needs access controls and retention locking beyond filesystem permissions.

A live feed describes acquisition mode. Report measurement time separately from receipt time even for delayed uploads. Historical products, model outputs, simulations and fire context retain distinct sources and timestamps. No correlation result grants operational wildfire prediction capability. See the [schema](database_schema.md), [methodology](scientific_methodology.md) and [registry](source_registry.md).
