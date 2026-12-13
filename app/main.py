"""Authenticated, versioned scientific API."""

import asyncio
import json
import logging
import secrets
from contextlib import asynccontextmanager
from typing import Annotated, Literal

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select

from app import crowd, db, processing, research, schemas, sources, vehicle
from app.analysis import MatchPolicy
from app.archive import ingest, lock
from app.config import VERSION, Settings, digest

logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
bearer = HTTPBearer(auto_error=False)
Cred = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def settings(request: Request):
    return request.app.state.settings


def admin(request: Request, cred: Cred):
    if not cred or not secrets.compare_digest(
        cred.credentials.encode(),
        settings(request).admin_token.get_secret_value().encode(),
    ):
        raise HTTPException(401, "Administrator bearer token required")


def device(request: Request, cred: Cred, x_device_id: Annotated[schemas.ID, Header()]):
    with request.app.state.engine.connect() as c:
        row = (
            c.execute(select(db.devices).where(db.devices.c.id == x_device_id))
            .mappings()
            .first()
        )
    if (
        not row
        or not cred
        or not secrets.compare_digest(
            row["token_hash"], digest(cred.credentials.encode())
        )
    ):
        raise HTTPException(401, "Invalid device credentials")
    return row


router = APIRouter(prefix="/api/v1", dependencies=[Depends(admin)])
public = APIRouter(prefix="/api/v1")


@public.get("/health")
def health(request: Request):
    with request.app.state.engine.connect() as c:
        c.execute(select(db.sources.c.id).limit(1))
    return {"status": "ok", "version": VERSION}


@router.post("/devices/register", status_code=201)
def register(request: Request, item: schemas.Registration):
    token = secrets.token_urlsafe(32)
    try:
        MatchPolicy(**item.protocol.match_policy)
    except ValueError:
        raise HTTPException(422, "Invalid match policy")
    with request.app.state.engine.begin() as c:
        lock(c)
        for table, identifier, values in (
            (
                db.sites,
                item.site_id,
                {
                    "lat": item.lat,
                    "lon": item.lon,
                    "context": item.context.model_dump(),
                },
            ),
            (
                db.experiments,
                item.experiment_id,
                {"config": item.protocol.model_dump(mode="json")},
            ),
        ):
            prior = (
                c.execute(select(table).where(table.c.id == identifier))
                .mappings()
                .first()
            )
            if prior and any(prior[k] != v for k, v in values.items()):
                raise HTTPException(409, "Site or experiment configuration conflict")
            if not prior:
                c.execute(table.insert().values(id=identifier, **values))
        if c.scalar(select(db.devices.c.id).where(db.devices.c.id == item.device_id)):
            raise HTTPException(409, "Device already registered")
        device_config = {
            **item.configuration,
            **({"firmware": item.firmware} if item.firmware else {}),
            **({"antenna": item.antenna} if item.antenna else {}),
        }
        c.execute(
            db.devices.insert().values(
                id=item.device_id,
                site_id=item.site_id,
                experiment_id=item.experiment_id,
                configuration=device_config,
                kind=item.kind,
                model=item.model,
                token_hash=digest(token.encode()),
            )
        )
        if item.kind == "vehicle":
            c.execute(
                db.vehicles.insert().values(
                    device_id=item.device_id, **vehicle.classify(item)
                )
            )
    return {"device_id": item.device_id, "token": token}


@router.get("/devices")
@router.get("/devices/{device_id}")
def devices(request: Request, device_id: str | None = None):
    query = select(*(col for col in db.devices.c if col.name != "token_hash"))
    if device_id:
        query = query.where(db.devices.c.id == device_id)
    with request.app.state.engine.connect() as c:
        rows = c.execute(query).mappings().all()
    if device_id and not rows:
        raise HTTPException(404, "Unknown device")
    return rows[0] if device_id else rows


def ingestion_route(path, source):
    model, _ = processing.HANDLERS[source]

    @public.post(
        "/ingest/" + path,
        name="ingest_" + source,
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {
                    "application/json": {
                        "schema": {"$ref": "#/components/schemas/" + model.__name__}
                    }
                },
            }
        },
    )
    async def upload(request: Request, identity: Annotated[dict, Depends(device)]):
        if identity["kind"] != source:
            raise HTTPException(403, "Device type mismatch")
        if source == "vehicle":
            with request.app.state.engine.connect() as c:
                if not c.scalar(
                    select(db.vehicles.c.opt_in).where(
                        db.vehicles.c.device_id == identity["id"],
                        db.vehicles.c.capability != "UNSUPPORTED",
                    )
                ):
                    raise HTTPException(403, "Vehicle opt-in required")
        payload = bytearray()
        async for chunk in request.stream():
            if len(payload) + len(chunk) > settings(request).max_body_bytes:
                raise HTTPException(413, "Split the batch")
            payload.extend(chunk)
        return await run_in_threadpool(
            ingest,
            request.app.state.engine,
            settings(request).raw_dir,
            source,
            bytes(payload),
            lambda c, common, p: processing.process(c, common, p, identity),
            identity,
        )


for path, source in [
    ("um980/batch", "um980"),
    ("lfmc/sample", "field"),
    ("gnss-ir", "fixed_ir"),
    ("vehicle/batch", "vehicle"),
]:
    ingestion_route(path, source)


@router.post("/import/public/{source_id}")
def import_source(request: Request, source_id: str, options: schemas.ImportOptions):
    try:
        return sources.synchronize(
            request.app.state.engine, settings(request).raw_dir, source_id, options
        )
    except httpx.HTTPError:
        raise HTTPException(502, "Archive request failed")
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@router.post("/import/lfmc")
def import_lfmc(
    request: Request,
    options: schemas.ImportOptions,
    source_id: Literal["dryad_field", "dryad_model"] = "dryad_field",
):
    return import_source(request, source_id, options)


@router.get("/sites")
def list_sites(
    request: Request,
    prefix: str | None = None,
    limit: int = Query(500, ge=1, le=2000),
):
    query = select(db.sites).order_by(db.sites.c.id).limit(limit)
    if prefix:
        query = query.where(db.sites.c.id.startswith(prefix + ":"))
    with request.app.state.engine.connect() as c:
        rows = c.execute(query).mappings().all()
    return {"crs": "EPSG:4326", "count": len(rows), "sites": rows}


@router.get("/sources")
def catalog(request: Request):
    with request.app.state.engine.connect() as c:
        return c.execute(select(db.sources)).mappings().all()


@router.get("/sources/status")
@router.get("/system/status")
def status(request: Request):
    report = {}
    with request.app.state.engine.connect() as c:
        for source in sources.REGISTRY:
            last = (
                c.execute(
                    select(db.batches)
                    .where(db.batches.c.source == source)
                    .order_by(db.batches.c.ingested.desc())
                    .limit(1)
                )
                .mappings()
                .first()
            )
            report[source] = {
                "status": last["status"] if last else "no_receipts",
                "ingested": last["ingested"] if last else None,
            }
            if source in processing.HANDLERS:
                latest = c.scalar(
                    select(func.max(db.batches.c.ingested)).where(
                        db.batches.c.source == source, db.batches.c.status == "complete"
                    )
                )
                report[source]["last_success"] = latest
                report[source]["receipt_stale"] = (
                    latest is None
                    or (db.now() - latest).total_seconds()
                    > settings(request).freshness_seconds
                )
            table = {
                "um980": db.raw,
                "field": db.samples,
                "fixed_ir": db.arcs,
                "vehicle": db.mobile,
                "dryad_field": db.samples,
                "dryad_model": db.predictions,
                "pbo_h2o": db.nmri,
                "zenodo_nmri": db.nmri,
                "firms": db.fire,
                "calfire": db.fire,
            }.get(source)
            if table is not None:
                query = select(func.max(table.c.time))
                if table is not db.mobile:
                    query = query.where(table.c.source == source)
                observed = c.scalar(query)
                report[source]["latest_timestamp"] = observed
                if source in processing.HANDLERS:
                    if table is db.mobile:
                        query = query.join_from(
                            table, db.sessions, table.c.session == db.sessions.c.id
                        ).where(db.sessions.c.summary["mode"].as_string() == "live")
                    else:
                        query = query.where(table.c.mode == "live")
                    live = c.scalar(query)
                    report[source]["latest_live_timestamp"] = live
                    report[source]["live_stale"] = (
                        live is None
                        or (db.now() - live).total_seconds()
                        > settings(request).freshness_seconds
                    )
            if last:
                report[source]["last_result"] = last["result"]
    return report


@router.get("/vehicles/capabilities")
def capabilities(request: Request):
    with request.app.state.engine.connect() as c:
        return c.execute(select(db.vehicles)).mappings().all()


@router.get("/vehicles/sessions")
def sessions(request: Request, limit: int = Query(100, ge=1, le=1000)):
    with request.app.state.engine.connect() as c:
        return (
            c.execute(
                select(db.sessions).order_by(db.sessions.c.start.desc()).limit(limit)
            )
            .mappings()
            .all()
        )


def history_route(path, table):
    @router.get("/" + path, name=path.replace("/", "_"))
    def history(
        request: Request,
        site_id: str | None = None,
        source: str | None = None,
        mode: str | None = None,
        start: schemas.AwareDatetime | None = None,
        end: schemas.AwareDatetime | None = None,
        limit: int = Query(100, ge=1, le=1000),
        offset: int = Query(0, ge=0),
        species: str | None = None,
        experiment_id: str | None = None,
    ):
        query = select(
            table,
            db.sites.c.lat,
            db.sites.c.lon,
            db.batches.c.ingested,
            db.batches.c.checksum,
            db.batches.c.parser_version,
            db.runs.c.version,
        ).select_from(
            table.join(db.sites, table.c.site_id == db.sites.c.id)
            .join(db.batches, table.c.batch == db.batches.c.id)
            .join(db.runs, table.c.run == db.runs.c.id)
        )
        for key, value in {
            "site_id": site_id,
            "source": source,
            "mode": mode,
            "species": species,
            "experiment_id": experiment_id,
        }.items():
            if value is not None:
                if key not in table.c:
                    raise HTTPException(422, "Unsupported filter")
                query = query.where(table.c[key] == value)
        if start and end and start > end:
            raise HTTPException(422, "Inverted interval")
        if start:
            query = query.where(table.c.time >= start)
        if end:
            query = query.where(table.c.time <= end)
        query = (
            query.order_by(table.c.time.desc(), table.c.id).offset(offset).limit(limit)
        )
        with request.app.state.engine.connect() as c:
            rows = c.execute(query).mappings().all()
        if path.endswith("latest") and rows:
            rows = [r for r in rows if r["time"] == rows[0]["time"]]
        return {
            "crs": "EPSG:4326",
            "latest_timestamp": rows[0]["time"] if rows else None,
            "count": len(rows),
            "valid_count": sum(1 for r in rows if r["quality"]),
            "records": rows,
        }


for path, table in [
    ("observations/latest", db.raw),
    ("observations/history", db.raw),
    ("nmri/latest", db.nmri),
    ("nmri/history", db.nmri),
    ("analysis/transmissometry", db.transmission),
    ("analysis/gnss-ir", db.arcs),
    ("lfmc/observations", db.samples),
    ("lfmc/history", db.samples),
    ("lfmc/models", db.predictions),
    ("fires", db.fire),
]:
    history_route(path, table)


class AnalysisQuery(MatchPolicy):
    site_id: str
    species: str
    experiment_id: str | None = None
    mode: schemas.Mode = "historical"


@router.get("/analysis/nmri-lfmc")
@router.get("/analysis/gnss-t-lfmc")
def correlation(request: Request, query: Annotated[AnalysisQuery, Query()]):
    indicator = "nmri" if request.url.path.endswith("nmri-lfmc") else "gnss_t"
    if indicator == "gnss_t" and not query.experiment_id:
        raise HTTPException(422, "Select one experiment")
    if indicator == "nmri" and (query.experiment_id or query.mode != "historical"):
        raise HTTPException(422, "Select historical NMRI by site")
    policy = MatchPolicy(**query.model_dump(include=set(MatchPolicy.model_fields)))
    with request.app.state.engine.connect() as c:
        return research.compare(
            c,
            indicator,
            query.site_id,
            query.species,
            policy,
            query.experiment_id,
            query.mode,
        )


@router.get("/analysis/versions")
def versions(request: Request, limit: int = Query(20, ge=1, le=100)):
    with request.app.state.engine.connect() as c:
        return (
            c.execute(
                select(db.results).order_by(db.results.c.created.desc()).limit(limit)
            )
            .mappings()
            .all()
        )


@router.get("/analysis/crowdsourcing")
def reconstruction(
    request: Request,
    site_id: str,
    experiment_id: str,
    mode: schemas.Mode,
    minutes: int = 10,
):
    if minutes not in (5, 10, 20):
        raise HTTPException(422, "Expected 5, 10 or 20 minutes")
    return fit(request, site_id, experiment_id, mode, crowd.Experiment(minutes=minutes))


@router.post("/analysis/crowdsourcing")
def fit(
    request: Request,
    site_id: str,
    experiment_id: str,
    mode: schemas.Mode,
    config: crowd.Experiment,
):
    with request.app.state.engine.connect() as c:
        series = research.signals(c, site_id, experiment_id, mode)
    return {
        "mode": mode,
        "windows": crowd.windows(series, config.minutes, config),
        "evaluation": crowd.evaluate(series, config),
    }


@router.post("/analysis/simulate")
def simulation(config: crowd.Simulation):
    return crowd.simulate(config)


@router.post("/analysis/crowdsourcing/demo")
def crowdsourcing_demo(config: crowd.BenchmarkDemo):
    return crowd.benchmark_demo(config)


@router.get("/events/stream")
async def stream(
    request: Request,
    after: int = Query(0, ge=0),
    last_event_id: Annotated[int | None, Header(ge=0)] = None,
):
    def read(cursor):
        with request.app.state.engine.connect() as c:
            return (
                c.execute(
                    select(db.events)
                    .where(db.events.c.id > cursor)
                    .order_by(db.events.c.id)
                    .limit(100)
                )
                .mappings()
                .all()
            )

    async def changes():
        cursor = last_event_id if last_event_id is not None else after
        while not await request.is_disconnected():
            rows = await run_in_threadpool(read, cursor)
            for row in rows:
                cursor = row["id"]
                yield f"id: {cursor}\nevent: data-update\ndata: {json.dumps(row['payload'])}\n\n"
            if not rows:
                yield ": keepalive\n\n"
                await asyncio.sleep(2)

    return StreamingResponse(
        changes(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"}
    )


def create_app(config=None):
    @asynccontextmanager
    async def lifespan(app):
        if config is None:
            load_dotenv(".env")
        cfg = config or Settings()
        engine = db.connect(cfg.database_url)
        app.state.engine = engine
        app.state.settings = cfg
        try:
            with engine.begin() as c:
                lock(c)
                sources.seed(c)
            yield
        finally:
            engine.dispose()

    application = FastAPI(
        title="GNSS Wildfire Intelligence Platform",
        version=VERSION,
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
    )
    application.include_router(public)
    application.include_router(router)
    default_schema = application.openapi

    def openapi():
        spec = default_schema()
        for model, _ in processing.HANDLERS.values():
            schema = model.model_json_schema(
                ref_template="#/components/schemas/{model}"
            )
            spec["components"]["schemas"].update(schema.pop("$defs", {}))
            spec["components"]["schemas"][model.__name__] = schema
        return spec

    application.openapi = openapi
    return application


app = create_app()
