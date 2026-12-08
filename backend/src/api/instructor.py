from pathlib import PurePosixPath
from threading import Lock
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from backend.src import (
    auth,
    class_insights,
    insights,
    option_analysis,
    questions,
    results,
    scheduler,
)
from backend.src.api import repository
from backend.src.api.dependencies import Database
from backend.src.api.schemas import (
    CourseCreate,
    CourseUpdate,
    InstructorLogin,
    InstructorRegister,
)
from backend.src.ingestion import MAX_FILE_BYTES, ingest_bytes
from backend.src.models import SUPPORTED_SUFFIXES, Metadata, Options


def logged_in_instructor(request: Request, store: Database) -> dict:
    return auth.current_instructor(store, request)


Instructor = Annotated[dict, Depends(logged_in_instructor)]


def course_access(course_id: str, instructor: Instructor, store: Database) -> None:
    # Courses the instructor does not teach look the same as courses that do not exist.
    if not store.connection.execute(
        "SELECT 1 FROM course_instructors WHERE course_id = %s AND instructor_id = %s",
        (course_id, instructor["id"]),
    ).fetchone():
        raise HTTPException(404, "Course not found.")


router = APIRouter(prefix="/api/instructor")
# Every route below needs an instructor login; routes under one course also need
# the instructor to teach that course.
courses_router = APIRouter(prefix="/courses", dependencies=[Depends(logged_in_instructor)])
course_router = APIRouter(prefix="/courses/{course_id}", dependencies=[Depends(course_access)])
ingestion_lock = Lock()


@router.post("/auth/register", status_code=201)
def register_instructor(
    registration: InstructorRegister, response: Response, store: Database
):
    row = store.connection.execute(
        """INSERT INTO instructors (id, name, email, password_hash)
           VALUES (%s, %s, %s, %s)
           RETURNING id, name, email""",
        (
            uuid4().hex,
            registration.name,
            auth.normalize_email(registration.email),
            auth.hash_password(registration.password),
        ),
    ).fetchone()
    auth.create_session(store, auth.INSTRUCTOR, row["id"], response)
    return {"instructor": row}


@router.post("/auth/login")
def login_instructor(login: InstructorLogin, response: Response, store: Database):
    row = store.connection.execute(
        "SELECT id, name, email, password_hash FROM instructors WHERE LOWER(email) = %s",
        (auth.normalize_email(login.email),),
    ).fetchone()
    if not row or not auth.verify_password(login.password, row["password_hash"]):
        raise HTTPException(401, "Invalid email or password.")
    auth.create_session(store, auth.INSTRUCTOR, row["id"], response)
    return {"instructor": {key: row[key] for key in ("name", "email")}}


@router.post("/auth/logout")
def logout_instructor(request: Request, response: Response, store: Database):
    auth.clear_session(store, auth.INSTRUCTOR, request, response)
    return {"logged_out": True}


@router.get("/auth/me")
def current_instructor(instructor: Instructor):
    return {key: instructor[key] for key in ("name", "email")}


@course_router.get("/question-sets")
def question_sets(course_id: str, store: Database):
    return questions.list_sets(store, course_id)


@course_router.post("/question-sets", status_code=201)
def generate_questions(course_id: str, settings: questions.GenerateRequest, store: Database):
    return questions.generate(store, course_id, settings)


@course_router.get("/reinforcement-weeks")
def reinforcement_weeks(
    course_id: str, store: Database, week: int = Query(1, ge=1, le=52)
):
    return questions.reinforcement_weeks(store, course_id, week)


@course_router.get("/question-sets/{set_id}")
def question_set(course_id: str, set_id: str, store: Database):
    return questions.get_set(store, course_id, set_id)


@course_router.get("/question-sets/{set_id}/results")
def question_set_results(course_id: str, set_id: str, store: Database):
    return results.checkpoint_results(store, course_id, set_id)


@course_router.delete("/question-sets/{set_id}", status_code=204)
def delete_question_set(course_id: str, set_id: str, store: Database):
    questions.delete_set(store, course_id, set_id)
    return Response(status_code=204)


@course_router.post("/question-sets/{set_id}/publish")
def publish_questions(
    course_id: str, set_id: str, request: questions.PublishRequest, store: Database
):
    return questions.publish(store, course_id, set_id, request)


@course_router.post("/question-sets/{set_id}/close")
def close_questions(course_id: str, set_id: str, store: Database):
    return questions.close_set(store, course_id, set_id)


@course_router.post("/question-sets/{set_id}/reopen")
def reopen_questions(course_id: str, set_id: str, store: Database):
    return questions.reopen_set(store, course_id, set_id)


@course_router.post("/question-sets/{set_id}/questions/{question_id}")
def edit_question(
    course_id: str,
    set_id: str,
    question_id: str,
    edit: questions.QuestionEdit,
    instructor: Instructor,
    store: Database,
):
    return questions.edit_question(store, course_id, set_id, question_id, edit, instructor["id"])


@course_router.post("/question-sets/{set_id}/questions/{question_id}/options/{option_index}/review")
def review_option(
    course_id: str,
    set_id: str,
    question_id: str,
    option_index: int,
    request: option_analysis.ReviewRequest,
    instructor: Instructor,
    store: Database,
):
    return option_analysis.review(
        store, course_id, set_id, question_id, option_index, request, instructor["id"]
    )


@course_router.post("/weeks/{week}/insights", status_code=202)
def generate_insights(
    course_id: str, week: int, request: insights.GenerateRequest, store: Database
):
    return insights.start(store, course_id, week, request)


@course_router.get("/weeks/{week}/insights/status")
def insight_status(course_id: str, week: int, store: Database):
    return insights.get_job(store, course_id, week)


@course_router.get("/insights/status")
def insight_statuses(course_id: str, store: Database):
    return insights.get_statuses(store, course_id)


@course_router.get("/history")
def course_history(course_id: str, store: Database):
    return class_insights.history(store, course_id)


@course_router.get("/weeks/{week}/class-insights")
def class_insight_report(course_id: str, week: int, store: Database):
    return class_insights.get_report(store, course_id, week)


@course_router.post("/weeks/{week}/class-insights/retry", status_code=202)
def retry_class_insights(course_id: str, week: int, store: Database):
    return class_insights.retry(store, course_id, week)


@course_router.get("/quiz-schedules")
def quiz_schedules(course_id: str, store: Database):
    return scheduler.list_schedules(store, course_id)


@course_router.post("/quiz-schedules", status_code=201)
def schedule_quizzes(course_id: str, request: scheduler.ScheduleRequest, store: Database):
    return scheduler.create(store, course_id, request)


@course_router.delete("/quiz-schedules/{schedule_id}", status_code=204)
def cancel_schedule(course_id: str, schedule_id: str, store: Database):
    scheduler.cancel(store, course_id, schedule_id)
    return Response(status_code=204)


@courses_router.get("")
def courses(instructor: Instructor, store: Database):
    return repository.list_courses(store, instructor["id"])


@courses_router.post("", status_code=201)
def add_course(course: CourseCreate, instructor: Instructor, store: Database):
    return repository.create_course(store, course, instructor["id"])


@course_router.get("")
def course(course_id: str, store: Database):
    return repository.get_course(store, course_id)


@course_router.patch("")
def update_course(
    course_id: str, changes: CourseUpdate, instructor: Instructor, store: Database
):
    return repository.update_course(store, course_id, changes, instructor["id"])


@course_router.delete("", status_code=204)
def delete_course(course_id: str, store: Database):
    with ingestion_lock:
        repository.delete_course(store, course_id)
    return Response(status_code=204)


@course_router.get("/documents")
def documents(course_id: str, store: Database):
    return repository.list_documents(store, course_id)


@course_router.get("/enrolments")
def enrolments(course_id: str, store: Database):
    return repository.list_enrolments(store, course_id)


@course_router.delete("/enrolments/{student_id}", status_code=204)
def delete_enrolment(course_id: str, student_id: str, store: Database):
    repository.delete_enrolment(store, course_id, student_id)
    return Response(status_code=204)


@course_router.get("/documents/{document_id}")
def document(course_id: str, document_id: str, store: Database):
    return repository.get_document(store, course_id, document_id)


@course_router.delete("/documents/{document_id}", status_code=204)
def delete_document(course_id: str, document_id: str, store: Database):
    with ingestion_lock:
        repository.delete_document(store, course_id, document_id)
    return Response(status_code=204)


def process_document(store, course_id, content, filename, kind, week):
    with ingestion_lock:
        # The course may have been deleted while the upload was being received.
        repository.get_course(store, course_id)
        return ingest_bytes(
            store,
            content,
            filename,
            Metadata(course_id, filename, PurePosixPath(filename).stem, kind, week),
            Options(),
        )


@course_router.post("/documents", status_code=201)
async def add_document(
    course_id: str,
    request: Request,
    store: Database,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
    kind: Literal["lecture", "tutorial", "reading", "syllabus", "rubric", "other"] = "lecture",
    week: Annotated[int | None, Query(ge=1, le=52)] = None,
):
    await run_in_threadpool(repository.get_course, store, course_id)
    if "/" in filename or "\\" in filename or any(ord(char) < 32 for char in filename):
        raise HTTPException(
            422, "Provide a filename without path separators or control characters."
        )
    if PurePosixPath(filename).suffix.lower() not in SUPPORTED_SUFFIXES:
        raise HTTPException(415, "Choose a PDF, TXT, Markdown, PNG, or JPEG file.")
    length = request.headers.get("content-length")
    if length:
        try:
            if int(length) < 0:
                raise ValueError
            if int(length) > MAX_FILE_BYTES:
                raise HTTPException(413, "Files must be 50 MiB or smaller.")
        except ValueError as exc:
            raise HTTPException(400, "Invalid content length.") from exc
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_FILE_BYTES:
            raise HTTPException(413, "Files must be 50 MiB or smaller.")
        content.extend(chunk)
    return await run_in_threadpool(
        process_document, store, course_id, bytes(content), filename, kind, week
    )


router.include_router(courses_router)
router.include_router(course_router)
