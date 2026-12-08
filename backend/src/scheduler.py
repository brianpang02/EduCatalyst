import logging
from datetime import UTC, datetime, timedelta
from threading import Event
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException
from psycopg.types.json import Jsonb
from pydantic import AwareDatetime, Field, model_validator

from backend.src import class_insights, insights, questions
from backend.src.api.repository import get_course
from backend.src.store import Store

logger = logging.getLogger(__name__)
WORKER_LOCK = 5743201902


class ScheduleRequest(questions.GenerateRequest):
    run_at: AwareDatetime
    timezone: str = Field(max_length=100)
    repeat_weeks: int = Field(default=1, ge=1, le=52)

    @model_validator(mode="after")
    def valid_schedule(self):
        if self.run_at <= datetime.now(UTC):
            raise ValueError("Choose a future date and time.")
        if self.week + self.repeat_weeks - 1 > 52:
            raise ValueError("The final teaching week cannot exceed 52.")
        try:
            ZoneInfo(self.timezone)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Choose a valid timezone.") from None
        return self


def list_schedules(store: Store, course_id: str) -> list[dict]:
    get_course(store, course_id)
    return store.connection.execute(
        "SELECT * FROM quiz_schedules WHERE course_id = %s ORDER BY run_at, id", (course_id,)
    ).fetchall()


def create(store: Store, course_id: str, request: ScheduleRequest) -> list[dict]:
    start = request.run_at.astimezone(ZoneInfo(request.timezone))
    with store.connection.transaction():
        if not store.connection.execute(
            "SELECT id FROM courses WHERE id = %s FOR KEY SHARE", (course_id,)
        ).fetchone():
            raise HTTPException(404, "Course not found.")
        for offset in range(request.repeat_weeks):
            store.connection.execute(
                """INSERT INTO quiz_schedules
                   (id, course_id, week, count, difficulty, format, run_at, instructions,
                    reinforcement_weeks, reinforcement_insight_count, reinforcement_count)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (uuid4().hex, course_id, request.week + offset, request.count,
                 request.difficulty, request.format, start + timedelta(weeks=offset),
                 request.instructions, Jsonb(request.reinforcement_weeks),
                 request.reinforcement_insight_count,
                 request.reinforcement_count),
            )
    return list_schedules(store, course_id)


def cancel(store: Store, course_id: str, schedule_id: str):
    row = store.connection.execute(
        """DELETE FROM quiz_schedules WHERE id = %s AND course_id = %s
           AND status IN ('scheduled', 'failed') RETURNING id""", (schedule_id, course_id)
    ).fetchone()
    if not row:
        raise HTTPException(409, "Only pending or failed schedules can be removed.")


def run_due() -> bool:
    store = Store()
    try:
        # A session lock prevents duplicate work across backend processes and releases on crash.
        if not store.connection.execute(
            "SELECT pg_try_advisory_lock(%s) AS acquired", (WORKER_LOCK,)
        ).fetchone()["acquired"]:
            return False
        job = store.connection.execute(
            """UPDATE quiz_schedules SET status = 'running', error = NULL
               WHERE id = (SELECT id FROM quiz_schedules
                   WHERE status = 'running' OR (status = 'scheduled' AND run_at <= now())
                   ORDER BY run_at, id LIMIT 1)
                 AND status IN ('scheduled', 'running') RETURNING *"""
        ).fetchone()
        if not job:
            return False

        # Runs in the transaction that saves the draft, so the two can't disagree.
        def mark_completed(set_id: str) -> None:
            store.connection.execute(
                """UPDATE quiz_schedules SET status = 'completed', question_set_id = %s
                   WHERE id = %s""", (set_id, job["id"])
            )

        try:
            settings = questions.GenerateRequest(**{
                key: job[key]
                for key in (
                    "week", "count", "difficulty", "format", "instructions",
                    "reinforcement_weeks", "reinforcement_insight_count", "reinforcement_count",
                )
            })
            questions.generate(store, job["course_id"], settings, after_save=mark_completed)
        except Exception as exc:
            detail = (
                exc.detail if isinstance(exc, HTTPException)
                else "Generation failed. Schedule a new attempt."
            )
            logger.exception("Scheduled quiz generation failed: %s", job["id"])
            store.connection.execute(
                "UPDATE quiz_schedules SET status = 'failed', error = %s WHERE id = %s",
                (detail, job["id"]),
            )
        return True
    finally:
        store.close()


def run(stop: Event):
    while not stop.is_set():
        try:
            if run_due():
                continue
            # One job at a time, so the short class report goes before every student report.
            if class_insights.run_due():
                continue
            if insights.run_due():
                continue
        except Exception:
            logger.exception("Quiz scheduler could not check for due work")
        stop.wait(30)
