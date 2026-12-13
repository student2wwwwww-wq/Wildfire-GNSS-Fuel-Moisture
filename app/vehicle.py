"""No OEM driver is inferred from the presence of a navigation solution."""

from statistics import fmean
from typing import Protocol

from app.schemas import Registration, Satellite, VehicleBatch

PVT_FIELDS = frozenset({"lat", "lon", "time"})
RAW_SIGNAL_FIELDS = frozenset(Satellite.model_fields) - {"elevation", "azimuth"}


class VehicleGnssAdapter(Protocol):
    def capabilities(self) -> dict: ...
    def read_session(self) -> VehicleBatch: ...


class UnverifiedVehicleAdapter:
    """Configurable placeholder adapter for vehicles without verified OEM hardware access."""

    def __init__(self, registration: Registration):
        self._registration = registration

    def capabilities(self) -> dict:
        return classify(self._registration)

    def read_session(self) -> VehicleBatch:
        raise NotImplementedError(
            "No verified OEM GNSS interface is configured for this vehicle"
        )


def classify(registration: Registration):
    fields = set(registration.fields)
    status = "UNSUPPORTED"
    if registration.interface and PVT_FIELDS <= fields:
        status = "PVT_ONLY"
        if RAW_SIGNAL_FIELDS <= fields:
            status = "RAW_OBSERVABLES"
    missing = []
    if not registration.interface:
        missing.append("documented_interface")
    for field in sorted(PVT_FIELDS - fields):
        missing.append(f"pvt_field:{field}")
    for field in sorted(RAW_SIGNAL_FIELDS - fields):
        missing.append(f"raw_field:{field}")
    if not registration.antenna:
        missing.append("antenna_configuration")
    for key in ("make", "model_year"):
        if not registration.configuration.get(key):
            missing.append(f"vehicle_metadata:{key}")
    return {
        "capability": status,
        "opt_in": registration.opt_in,
        "report": {
            "interface": registration.interface,
            "fields": sorted(fields),
            "antenna": registration.antenna,
            "evidence": "operator_declared",
            "missing_requirements": missing,
        },
    }


def summarize(batch, capability, *, antenna: str | None = None):
    points = batch.records
    if capability == "UNSUPPORTED":
        raise ValueError("No documented vehicle interface")
    if capability == "PVT_ONLY" and any(p.satellite or p.vendor for p in points):
        raise ValueError("PVT_ONLY excludes satellite measurements")
    times = [p.time for p in points]
    duration = (max(times) - min(times)).total_seconds()
    if batch.window_minutes and duration < batch.window_minutes * 60 - 15:
        raise ValueError("Insufficient parking duration")
    signals = [p.satellite for p in points if p.satellite and p.quality]
    if capability == "RAW_OBSERVABLES" and not signals:
        raise ValueError("Missing satellite measurements")
    errors = [p.uncertainty_m for p in points if p.uncertainty_m is not None]
    return {
        "duration_s": duration,
        "window_minutes": batch.window_minutes,
        "antenna_location": antenna,
        "visible_satellites": len({(s.constellation, s.prn) for s in signals}),
        "valid_rate": fmean(
            p.quality and (capability == "PVT_ONLY" or p.satellite is not None)
            for p in points
        ),
        "mean_cn0_dbhz": fmean(s.cn0_dbhz for s in signals) if signals else None,
        "mean_uncertainty_m": fmean(errors) if errors else None,
        "mode": batch.mode,
    }
