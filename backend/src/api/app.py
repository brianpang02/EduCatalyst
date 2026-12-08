import logging
from contextlib import asynccontextmanager
from threading import Event, Thread

import psycopg
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from backend.src import scheduler
from backend.src.api import instructor, student
from backend.src.api.dependencies import Database
from backend.src.store import Store

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    store = Store()
    store.close()
    stop = Event()
    worker = Thread(target=scheduler.run, args=(stop,), daemon=True)
    worker.start()
    try:
        yield
    finally:
        stop.set()
        await run_in_threadpool(worker.join)


app = FastAPI(title="Synapse API", version="0.1.0", lifespan=lifespan)


@app.exception_handler(psycopg.Error)
async def database_error(request: Request, exc: psycopg.Error):
    if isinstance(exc, psycopg.errors.UniqueViolation):
        constraint = getattr(exc.diag, "constraint_name", "")
        if constraint in {
            "students_student_id_key",
            "students_email_key",
            "students_email_lower_idx",
        }:
            return JSONResponse(
                status_code=409,
                content={"detail": "A student with these details already exists."},
            )
        if constraint in {"instructors_email_key", "instructors_email_lower_idx"}:
            return JSONResponse(
                status_code=409,
                content={"detail": "An instructor with this email already exists."},
            )
        if constraint == "student_enrolments_pkey":
            return JSONResponse(
                status_code=409,
                content={"detail": "You are already enrolled in this course."},
            )
        if constraint == "question_responses_student_set_unique":
            return JSONResponse(
                status_code=409,
                content={"detail": "You have already submitted this checkpoint."},
            )
        return JSONResponse(
            status_code=409,
            content={
                "detail": "A course with this code already exists in this term.",
            },
        )
    logger.exception("Database request failed", exc_info=exc)
    return JSONResponse(
        status_code=503,
        content={
            "detail": "Synapse is unavailable right now. Try again in a moment.",
        },
    )


@app.get("/api/health")
def health(store: Database):
    store.connection.execute("SELECT 1")
    return {"status": "ok"}


app.include_router(instructor.router)
app.include_router(student.router)
