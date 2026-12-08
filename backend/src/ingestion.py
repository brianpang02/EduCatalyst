import hashlib
import json
import uuid
from dataclasses import asdict
from datetime import UTC, datetime
from importlib.metadata import version
from pathlib import Path

from psycopg.types.json import Jsonb

from backend.src.embeddings import CHUNKING_CONFIG, EMBEDDING_MODEL, build_chunks
from backend.src.extractors import extract
from backend.src.models import PIPELINE_VERSION, SUPPORTED_SUFFIXES, Metadata, Options
from backend.src.store import Store
from backend.src.vision import vision_model

MAX_FILE_BYTES = 50 * 1024 * 1024


def _json(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True)


def ingest(
    store: Store,
    path: Path,
    metadata: Metadata,
    options: Options,
    *,
    force: bool = False,
) -> dict:
    if path.suffix.lower() not in SUPPORTED_SUFFIXES:
        raise ValueError(f"Unsupported file format: {path.suffix or '(none)'}")
    if not path.is_file():
        raise ValueError(f"Not a file: {path}")
    with path.open("rb") as stream:
        content = stream.read(MAX_FILE_BYTES + 1)
    return ingest_bytes(store, content, path.name, metadata, options, force=force)


def ingest_bytes(
    store: Store,
    content: bytes,
    filename: str,
    metadata: Metadata,
    options: Options,
    *,
    force: bool = False,
) -> dict:
    suffix = Path(filename).suffix.lower()
    if suffix not in SUPPORTED_SUFFIXES:
        raise ValueError(f"Unsupported file format: {suffix or '(none)'}")
    if len(content) > MAX_FILE_BYTES:
        raise ValueError("File exceeds the 50 MiB limit.")
    digest = hashlib.sha256(content).hexdigest()
    packages = {
        name: version(name)
        for name in (
            "pypdf",
            "pypdfium2",
            "Pillow",
            "markdown-it-py",
            "openai",
        )
    }
    fingerprint = hashlib.sha256(
        _json(
            {
                "sha256": digest,
                "metadata": asdict(metadata),
                "options": asdict(options),
                "pipeline_version": PIPELINE_VERSION,
                "packages": packages,
                "suffix": suffix,
                "vision_model": vision_model(),
                "chunking": CHUNKING_CONFIG,
            }
        ).encode()
    ).hexdigest()
    connection = store.connection
    with connection.transaction():
        connection.execute(
            """INSERT INTO documents (id, course, source_key) VALUES (%s, %s, %s)
            ON CONFLICT (course, source_key) DO NOTHING""",
            (uuid.uuid4().hex, metadata.course, metadata.key),
        )
        document = connection.execute(
            "SELECT * FROM documents WHERE course = %s AND source_key = %s FOR UPDATE",
            (metadata.course, metadata.key),
        ).fetchone()
        document_id = document["id"]
        latest = connection.execute(
            f"""SELECT {store.run_columns} FROM runs r
            WHERE r.document_id = %s ORDER BY r.revision DESC LIMIT 1""",
            (document_id,),
        ).fetchone()
        if (
            latest
            and latest["fingerprint"] == fingerprint
            and not force
            and latest["status"] in {"extracted", "needs_review"}
        ):
            return {
                **store.decode(latest),
                "duplicate": True,
            }
        revision = latest["revision"] + 1 if latest else 1
        run_id = uuid.uuid4().hex
        connection.execute(
            """INSERT INTO runs
            (id, document_id, revision, fingerprint, status, created_at,
             metadata, options, sha256, filename, original)
            VALUES (%s, %s, %s, %s, 'processing', %s, %s, %s, %s, %s, %s)""",
            (
                run_id,
                document_id,
                revision,
                fingerprint,
                datetime.now(UTC).isoformat(),
                Jsonb(asdict(metadata)),
                Jsonb(asdict(options)),
                digest,
                filename,
                content,
            ),
        )
    try:
        extraction = extract(content, filename, options)
        chunks = build_chunks(extraction.units) if extraction.status == "extracted" else []
        result = {
            "schema_version": 1,
            "pipeline_version": PIPELINE_VERSION,
            "packages": packages,
            "run_id": run_id,
            "document_id": document_id,
            "revision": revision,
            "metadata": asdict(metadata),
            "options": asdict(options),
            "source": {"filename": filename, "sha256": digest},
            "status": extraction.status,
            "chunking": {**CHUNKING_CONFIG, "count": len(chunks)},
            **extraction.to_dict(),
        }
        with connection.transaction():
            connection.execute(
                "SELECT id FROM documents WHERE id = %s FOR UPDATE",
                (document_id,),
            )
            with connection.cursor() as cursor:
                cursor.executemany(
                    """INSERT INTO chunks
                    (id, run_id, ordinal, text, sources, embedding_model, embedding)
                    VALUES (%s, %s, %s, %s, %s, %s, %s::public.vector)""",
                    [
                        (
                            uuid.uuid4().hex,
                            run_id,
                            index,
                            chunk.text,
                            Jsonb(chunk.sources),
                            EMBEDDING_MODEL,
                            json.dumps(chunk.embedding),
                        )
                        for index, chunk in enumerate(chunks)
                    ],
                )
            connection.execute(
                "UPDATE runs SET status = %s, extraction = %s WHERE id = %s",
                (extraction.status, Jsonb(result), run_id),
            )
            if extraction.status == "extracted":
                # An older concurrent run finishing late must not replace a newer active revision.
                connection.execute(
                    """UPDATE documents SET active_run_id = %s WHERE id = %s AND
                    (active_run_id IS NULL OR
                     (SELECT revision FROM runs WHERE id = active_run_id) < %s)""",
                    (run_id, document_id, revision),
                )
    except (Exception, KeyboardInterrupt) as exc:
        with connection.transaction():
            connection.execute(
                "UPDATE runs SET status = 'failed', error = %s WHERE id = %s",
                (f"{type(exc).__name__}: {exc}", run_id),
            )
        if isinstance(exc, KeyboardInterrupt):
            raise
    return {**store.get_run(run_id), "duplicate": False}


def retry(store: Store, run_id: str, options: Options | None = None) -> dict:
    run = store.get_run(run_id)
    content = store.get_original(run_id)
    if hashlib.sha256(content).hexdigest() != run["sha256"]:
        raise ValueError("Retained original has changed. Ingest the source file again.")
    metadata = dict(run["metadata"])
    metadata.pop("visibility", None)  # Older revisions may still contain this removed field.
    return ingest_bytes(
        store,
        content,
        run["filename"],
        Metadata(**metadata),
        options
        or Options(
            **{
                name: value
                for name, value in run["options"].items()
                if name in Options.__dataclass_fields__
            }
        ),
        force=True,
    )


def inspect_run(store: Store, run_id: str) -> dict:
    run = store.get_run(run_id)
    if run["status"] in {"processing", "failed"}:
        return {"run": run}
    return store.get_extraction(run_id)
