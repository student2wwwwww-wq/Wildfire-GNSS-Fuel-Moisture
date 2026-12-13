from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
)

ID = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-][A-Za-z0-9_.:-]{0,99}$")]
Positive = Annotated[float, Field(gt=0)]
Nonnegative = Annotated[float, Field(ge=0)]
Azimuth = Annotated[float, Field(ge=0, lt=360)]
Elevation = Annotated[float, Field(ge=0, le=90)]


def utc(value):
    if value.timestamp() > datetime.now(UTC).timestamp() + 120:
        raise ValueError("Observation clock more than 120 seconds ahead")
    return value.astimezone(UTC)


Time = Annotated[AwareDatetime, AfterValidator(utc)]
Mode = Literal["live", "historical"]


class Model(BaseModel):
    model_config = ConfigDict(
        extra="forbid", allow_inf_nan=False, str_strip_whitespace=True
    )


class Location(Model):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Context(Model):
    species: str | None = Field(None, min_length=1)
    vegetation: str | None = Field(None, min_length=1)
    conditions: str | None = Field(None, min_length=1)
    footprint_m: Nonnegative | None = None
    uncertainty: Nonnegative | None = None


class Cell(Model):
    az_min: Azimuth
    az_max: float = Field(gt=0, le=360)
    el_min: Elevation
    el_max: Elevation
    db: float

    @model_validator(mode="after")
    def bounds(self):
        if self.az_min >= self.az_max or self.el_min >= self.el_max:
            raise ValueError("Split wrapped sectors at north and use increasing bounds")
        return self


class Calibration(Model):
    id: ID
    constellation: ID = "GPS"
    signal: ID = "L1CA"
    frequency_hz: Positive = 1575420000
    b0_db: float
    frame: list[Cell] = Field(min_length=1, max_length=5000)


class Protocol(Model):
    calibration: Calibration | None = None
    tolerance_s: float = Field(default=1, ge=0, lt=7.5)
    protocol_version: ID = "1"
    match_policy: dict = {}


class Registration(Location):
    device_id: ID
    site_id: ID
    experiment_id: ID
    kind: Literal["um980", "field", "fixed_ir", "vehicle"]
    model: ID
    context: Context = Context()
    protocol: Protocol = Protocol()
    configuration: dict = {}
    opt_in: bool = False
    interface: ID | None = None
    fields: list[ID] = []
    firmware: str | None = Field(None, min_length=1, max_length=100)
    antenna: str | None = None


class Batch(Model):
    batch_id: ID
    mode: Mode


class Satellite(Model):
    constellation: ID
    prn: int = Field(gt=0, le=999)
    signal: ID
    frequency_hz: Positive
    cn0_dbhz: float = Field(gt=0, le=80)
    elevation: Elevation | None = None
    azimuth: Azimuth | None = None


class Reading(Satellite):
    time: Time
    metadata: dict = {}
    quality: bool = True


class PairedReading(Reading):
    role: Literal["reference", "test"]


class ReceiverFile(Model):
    role: Literal["reference", "test"]
    format: Literal["csv", "jsonl", "obsvma", "obsvmb", "rtcm3"]
    content_b64: str
    geometry_b64: str | None = None
    gps_week: int | None = None
    gps_utc_offset_s: int | None = None
    binary_gps_fine: tuple[int, int] | None = None


class Epochs(Batch):
    records: list[PairedReading] = Field(default=[], max_length=5000)
    files: list[ReceiverFile] = Field(default=[], max_length=2)


class Arc(Batch):
    samples: list[Reading] = Field(min_length=3, max_length=10000)
    antenna_height_m: Positive
    stationary: Literal[True]
    azimuth_mask: tuple[float, float] = (0, 360)


class Sample(Batch, Location):
    sample_id: ID
    species: str = Field(min_length=1, max_length=150)
    time: Time
    fresh_g: Positive
    dry_g: Positive
    replicate: int = Field(gt=0)
    method: str = Field(min_length=1)
    uncertainty: Nonnegative | None = None
    material: Literal["living", "post_harvest"]
    quality: bool = True

    @model_validator(mode="after")
    def masses(self):
        if self.fresh_g < self.dry_g:
            raise ValueError("Fresh mass below dry mass")
        return self


class Position(Location):
    time: Time
    speed_mps: Nonnegative | None = None
    heading: Azimuth | None = None
    uncertainty_m: Nonnegative | None = None
    satellite: Satellite | None = None
    quality: bool = True
    vendor: dict[
        Literal["snr", "pseudorange", "carrier_phase", "doppler"], tuple[float, ID]
    ] = {}


class VehicleBatch(Batch):
    session_id: ID
    moving: bool
    records: list[Position] = Field(min_length=1, max_length=5000)
    window_minutes: Literal[5, 10, 20] | None = None

    @model_validator(mode="after")
    def validate_stationary(self):
        if self.moving and self.window_minutes:
            raise ValueError("Parking windows require stationary sessions")
        if not self.moving and any((p.speed_mps or 0) > 0.5 for p in self.records):
            raise ValueError("Motion conflicts with stationary session")
        return self


class Product(Location):
    site_id: str = Field(min_length=1)
    time: Time
    value: float
    species: str | None = None
    uncertainty: Nonnegative | None = None
    quality: bool
    metadata: dict
    id: str | None = None


class ImportOptions(Model):
    site_id: ID | None = None
    good_flags: list[str] = []
    bbox: tuple[float, float, float, float] | None = None
    start: str | None = None
    end: str | None = None
    day_range: int | None = Field(default=None, ge=1, le=5)
    context: Context = Context()

    @model_validator(mode="after")
    def validate_bbox(self):
        if self.bbox:
            w, s, e, n = self.bbox
            if not (-180 <= w < e <= 180 and -90 <= s < n <= 90):
                raise ValueError("Expected west,south,east,north")
        return self
