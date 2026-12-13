"""SQLAlchemy Core schema. Measurements link to a receipt and a processing run."""

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Table,
    TypeDecorator,
    UniqueConstraint,
    create_engine,
    event,
)


class UTCInstant(TypeDecorator):
    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("UTC offset required")
        return value.astimezone(UTC)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return (
            value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
        )


def connect(url):
    engine = create_engine(url, pool_pre_ping=True, hide_parameters=True)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def enable_fk(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

    return engine


schema = MetaData()


def uid():
    return uuid4().hex


def now():
    return datetime.now(UTC)


def col(name, dtype=String, optional=False, index=False):
    return Column(name, dtype, nullable=optional, index=index)


def link(name, table, optional=False):
    return Column(
        name, String, ForeignKey(table + ".id"), nullable=optional, index=True
    )


def table(name, *fields):
    return Table(
        name, schema, Column("id", String, primary_key=True, default=uid), *fields
    )


sites = table("sites", col("lat", Float), col("lon", Float), col("context", JSON))
experiments = table("research_experiments", col("config", JSON))
devices = table(
    "devices",
    link("site_id", "sites"),
    link("experiment_id", "research_experiments"),
    col("kind"),
    col("model"),
    col("token_hash"),
    col("configuration", JSON),
)
vehicles = table(
    "vehicle_profiles",
    link("device_id", "devices"),
    col("capability"),
    col("opt_in", Boolean),
    col("report", JSON),
    UniqueConstraint("device_id"),
)
sources = table("data_sources", col("mode"), col("attribution"))
batches = table(
    "ingestion_batches",
    col("batch_id"),
    link("device_id", "devices", True),
    link("source", "data_sources"),
    col("producer"),
    col("checksum", index=True),
    col("ingested", UTCInstant, index=True),
    col("parser_version"),
    col("status"),
    col("result", JSON, True),
    UniqueConstraint("producer", "batch_id"),
)
runs = table(
    "processing_runs",
    link("batch", "ingestion_batches"),
    col("version"),
    col("started", UTCInstant),
    col("parameters", JSON),
    col("status"),
)
qc = table(
    "quality_control_records",
    link("batch", "ingestion_batches"),
    col("reason"),
    col("details", JSON),
)
sessions = table(
    "observation_sessions",
    link("device_id", "devices"),
    col("session_id"),
    col("start", UTCInstant),
    col("end", UTCInstant),
    col("moving", Boolean),
    col("summary", JSON),
    UniqueConstraint("device_id", "session_id"),
)


def observations(name, *fields):
    return table(
        name,
        link("batch", "ingestion_batches"),
        link("run", "processing_runs"),
        link("source", "data_sources"),
        link("site_id", "sites"),
        link("experiment_id", "research_experiments", True),
        col("time", UTCInstant, index=True),
        col("mode", index=True),
        col("quality", Boolean),
        col("metadata", JSON),
        *fields,
    )


raw = observations(
    "gnss_raw_observations",
    link("device_id", "devices"),
    col("role"),
    col("constellation"),
    col("prn", Integer, index=True),
    col("signal"),
    col("frequency_hz", Float),
    col("cn0_dbhz", Float),
    col("azimuth", Float, True),
    col("elevation", Float, True),
    UniqueConstraint(
        "device_id", "role", "time", "constellation", "prn", "signal", "frequency_hz"
    ),
)
Index("ix_pair_candidates", raw.c.experiment_id, raw.c.site_id, raw.c.prn, raw.c.time)
transmission = observations(
    "gnss_t_measurements",
    link("reference", "gnss_raw_observations"),
    link("test", "gnss_raw_observations"),
    col("raw_db", Float),
    col("corrected_db", Float, True),
    col("azimuth", Float, True),
    col("elevation", Float, True),
    UniqueConstraint("reference"),
    UniqueConstraint("test"),
)
arcs = observations(
    "gnss_ir_observations",
    col("amplitude_vv", Float),
    col("phase_deg", Float),
    col("reflector_height_m", Float),
)
nmri = observations(
    "nmri_measurements", col("value", Float), col("uncertainty", Float, True)
)
samples = observations(
    "lfmc_samples",
    col("sample_id"),
    col("species", index=True),
    col("value", Float),
    col("material"),
    col("fresh_g", Float, True),
    col("dry_g", Float, True),
    col("uncertainty", Float, True),
    UniqueConstraint("source", "sample_id"),
)
predictions = observations(
    "lfmc_model_outputs",
    col("species", index=True),
    col("value", Float),
    col("uncertainty", Float, True),
)
mobile = table(
    "vehicle_observations",
    link("session", "observation_sessions"),
    link("run", "processing_runs"),
    col("time", UTCInstant, index=True),
    col("quality", Boolean),
    col("measurements", JSON),
)
windows = table(
    "crowdsourcing_windows",
    link("experiment_id", "research_experiments"),
    link("site_id", "sites"),
    link("run", "processing_runs"),
    col("start", UTCInstant),
    col("minutes", Integer),
    col("mode"),
    col("features", JSON),
)
results = table(
    "correlation_results",
    link("run", "processing_runs"),
    link("site_id", "sites"),
    col("indicator"),
    col("species", index=True),
    col("created", UTCInstant),
    col("matched_count", Integer),
    col("analysis", JSON),
)
fire = observations(
    "fire_events",
    col("event_id", index=True),
    col("updated", UTCInstant),
    col("perimeter", JSON, True),
    UniqueConstraint("source", "event_id", "updated"),
)
events = Table(
    "events",
    schema,
    Column("id", Integer, primary_key=True),
    link("batch", "ingestion_batches"),
    col("created", UTCInstant),
    col("payload", JSON),
)
