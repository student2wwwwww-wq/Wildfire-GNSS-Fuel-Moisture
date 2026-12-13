"""Store input before parsing. A failed transaction cannot discard the raw bytes."""

import hashlib
import json
import logging
import os
import shutil
from pathlib import Path
from tempfile import NamedTemporaryFile

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app import db
from app.config import VERSION

logger = logging.getLogger("wildfire.audit")


def archive(root: Path, data: bytes | Path):
    directory = root / "sha256"
    directory.mkdir(exist_ok=True, parents=True)
    if isinstance(data, Path):
        with data.open("rb") as f:
            checksum = hashlib.file_digest(f, "sha256").hexdigest()
    else:
        checksum = hashlib.sha256(data).hexdigest()
    path = directory / checksum
    if not path.exists():
        with NamedTemporaryFile(dir=directory, delete=False) as temp:
            staged = Path(temp.name)
        try:
            with staged.open("wb") as temp:
                if isinstance(data, Path):
                    with data.open("rb") as source:
                        shutil.copyfileobj(source, temp)
                else:
                    temp.write(data)
                temp.flush()
                os.fsync(temp.fileno())
            try:
                os.link(staged, path)
            except FileExistsError:
                pass
        finally:
            staged.unlink()
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != checksum:
            raise RuntimeError("Archive integrity failure")
    return checksum, path


def lock(connection):
    if connection.dialect.name == "postgresql":
        connection.execute(text("SELECT pg_advisory_xact_lock(784915)"))
    else:
        connection.exec_driver_sql("BEGIN IMMEDIATE")


def ingest(engine, root, source, data, handler, device=None, parameters=None):
    checksum, path = archive(root, data)
    producer = "device:" + device["id"] if device else "public:" + source
    key = checksum
    if device:
        try:
            obj = json.loads(data)
            if (
                isinstance(obj, dict)
                and isinstance(obj.get("batch_id"), str)
                and len(obj["batch_id"]) <= 100
                and "\x00" not in obj["batch_id"]
            ):
                key = obj["batch_id"]
        except ValueError:
            pass
    else:
        key = hashlib.sha256(
            (checksum + json.dumps(parameters, sort_keys=True)).encode()
        ).hexdigest()
    with engine.begin() as c:
        lock(c)
        prior = (
            c.execute(
                select(db.batches).where(
                    db.batches.c.producer == producer, db.batches.c.batch_id == key
                )
            )
            .mappings()
            .first()
        )
        if prior and prior["checksum"] != checksum:
            raise HTTPException(409, "Batch ID already bound to different bytes")
        if prior and prior["status"] == "complete":
            return prior["result"]
        batch = prior["id"] if prior else db.uid()
        if not prior:
            c.execute(
                db.batches.insert().values(
                    id=batch,
                    producer=producer,
                    source=source,
                    checksum=checksum,
                    ingested=db.now(),
                    parser_version=VERSION,
                    status="received",
                    device_id=device["id"] if device else None,
                    batch_id=key,
                )
            )
    # A separate transaction retains the receipt if decoding or science fails.
    with engine.begin() as c:
        lock(c)
        current = (
            c.execute(select(db.batches).where(db.batches.c.id == batch))
            .mappings()
            .one()
        )
        if current["status"] == "complete":
            return current["result"]
        run = db.uid()
        c.execute(
            db.runs.insert().values(
                id=run,
                batch=batch,
                version=VERSION,
                started=db.now(),
                parameters=parameters or {},
                status="processing",
            )
        )
        common = {"source": source, "batch": batch, "run": run}
        try:
            with c.begin_nested():
                result = jsonable_encoder(
                    dict(
                        **common,
                        checksum=checksum,
                        version=VERSION,
                        **handler(c, common, path),
                    )
                )
                c.execute(
                    db.events.insert().values(
                        batch=batch, created=db.now(), payload=result
                    )
                )
            status = "complete"
            error = None
        except Exception as exc:  # noqa: BLE001 - preserve a failed run even for unexpected decoder failures
            status = "failed"
            if isinstance(exc, ValidationError):
                error = HTTPException(
                    422,
                    [{"field": e["loc"], "error": e["msg"]} for e in exc.errors()[:10]],
                )
            elif isinstance(exc, IntegrityError):
                error = HTTPException(409, "Duplicate or conflicting record")
            elif isinstance(exc, (ValueError, UnicodeError)):
                error = HTTPException(422, str(exc)[:250])
            else:
                error = HTTPException(500, "Processing failed. Retry the same batch.")
            result = {"code": error.status_code, "error": error.detail}
            c.execute(
                db.qc.insert().values(
                    batch=batch,
                    reason=type(exc).__name__,
                    details=jsonable_encoder(result),
                )
            )
            logger.error("batch=%s failed type=%s", batch, type(exc).__name__)
        c.execute(db.runs.update().where(db.runs.c.id == run).values(status=status))
        c.execute(
            db.batches.update()
            .where(db.batches.c.id == batch)
            .values(status=status, result=jsonable_encoder(result))
        )
    if error:
        raise error
    logger.info("source=%s batch=%s run=%s complete", source, batch, run)
    return result
