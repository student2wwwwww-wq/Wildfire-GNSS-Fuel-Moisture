# Automotive integration

A local gateway implements `VehicleGnssAdapter` and reports capability before upload. When no OEM interface has been verified, `UnverifiedVehicleAdapter` produces a structured capability report with explicit `missing_requirements` (missing interface, PVT fields, raw signal fields, antenna configuration, and vehicle `make` / `model_year`) rather than fabricating hardware connectivity. Start at `UNSUPPORTED`. Obtain make, model, year, firmware, API entitlement, antenna placement, supported signals, time base, sampling rate, units and a de-identified capture before validating an integration.

| Evidence from documented interface | Capability |
| --- | --- |
| No accessible interface | UNSUPPORTED |
| Timestamped position or navigation solution alone | PVT_ONLY |
| Per-satellite identity, signal, time and measured C/N₀ with documented units | RAW_OBSERVABLES |

Check OEM developer and telematics terms first. On Android Automotive check [GnssStatus](https://developer.android.com/reference/android/location/GnssStatus) and [GnssMeasurement](https://developer.android.com/reference/android/location/GnssMeasurement) availability, permissions and signal semantics on the target device. For a documented serial port verify NMEA sentences and vendor fields. Browser geolocation and an OBD-II connector alone establish no satellite access.

Use random device and session IDs. Obtain affirmative opt-in before transmitting. The gateway must discard license plates, personal identifiers and unnecessary vendor fields before sending. Limit positions to the precision consented to. Use private encrypted transport and restrict archive access. Return session summaries with duration, movement, satellite visibility, valid fraction, quality, and position uncertainty. Keep 5, 10 and 20 minute stationary windows separate from moving observations. Automotive uploads never enter the paired or fixed-reflection pipelines automatically.
