from pathlib import PurePosixPath
from threading import Lock
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from backend.src import auth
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
            Metadata(course_id, filename, PurePosixPath(filename).stem, kind, week=week),
            Options(),
        )


@course_router.post("/documents", status_code=201)
async def add_document(
    course_id: str,
    request: Request,
    store: Database,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
    week: Annotated[int, Query(ge=1, le=52)],
    kind: Literal["lecture", "tutorial", "reading", "syllabus", "rubric", "other"] = "lecture",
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
