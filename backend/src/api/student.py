from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response

from backend.src import auth
from backend.src.api.dependencies import Database
from backend.src.api.schemas import StudentLogin, StudentRegister

router = APIRouter(prefix="/api/student")


@router.post("/auth/register", status_code=201)
def register_student(
    registration: StudentRegister, response: Response, store: Database
):
    student_id = auth.normalize_student_id(registration.student_id)
    email = auth.normalize_email(registration.email)
    row = store.connection.execute(
        """INSERT INTO students (id, student_id, name, email, password_hash)
           VALUES (%s, %s, %s, %s, %s)
           RETURNING id, student_id, name, email""",
        (
            uuid4().hex,
            student_id,
            registration.name,
            email,
            auth.hash_password(registration.password),
        ),
    ).fetchone()
    auth.create_session(store, auth.STUDENT, row["id"], response)
    return {"student": row}


@router.post("/auth/login")
def login_student(login: StudentLogin, response: Response, store: Database):
    identifier = login.identifier.strip()
    row = store.connection.execute(
        """SELECT id, student_id, name, email, password_hash
           FROM students
           WHERE student_id = %s OR LOWER(email) = %s""",
        (auth.normalize_student_id(identifier), auth.normalize_email(identifier)),
    ).fetchone()
    if not row or not auth.verify_password(login.password, row["password_hash"]):
        raise HTTPException(401, "Invalid student ID/email or password.")
    auth.create_session(store, auth.STUDENT, row["id"], response)
    return {"student": {key: row[key] for key in ("student_id", "name", "email")}}


@router.post("/auth/logout")
def logout_student(request: Request, response: Response, store: Database):
    auth.clear_session(store, auth.STUDENT, request, response)
    return {"logged_out": True}


@router.get("/auth/me")
def current_student(request: Request, store: Database):
    student = auth.current_student(store, request)
    return {key: student[key] for key in ("student_id", "name", "email")}


@router.get("/dashboard")
def student_dashboard(request: Request, store: Database):
    student = auth.current_student(store, request)
    courses = list(store.connection.execute(
        """SELECT c.id, c.code, c.name, c.term, c.description, c.color, e.enrolled_at
           FROM student_enrolments e
           JOIN courses c ON c.id = e.course_id
           WHERE e.student_id = %s
           ORDER BY c.code, c.term""",
        (student["id"],),
    ))
    return {
        "student": {key: student[key] for key in ("student_id", "name", "email")},
        "courses": courses,
        "up_next": [],
        "recent_reviews": [],
    }


@router.get("/enrolments/{enrolment_token}")
def enrolment_preview(enrolment_token: str, request: Request, store: Database):
    """What a join link leads to, so the student can confirm before joining."""
    student = auth.current_student(store, request)
    course = store.connection.execute(
        """SELECT c.id, c.code, c.name, c.term, c.description, c.color,
                  COALESCE(
                      (SELECT array_agg(i.name ORDER BY ci.added_at, i.name)
                       FROM course_instructors ci JOIN instructors i ON i.id = ci.instructor_id
                       WHERE ci.course_id = c.id),
                      '{}'
                  ) AS instructors,
                  EXISTS (
                      SELECT 1 FROM student_enrolments e
                      WHERE e.course_id = c.id AND e.student_id = %s
                  ) AS already_enrolled
           FROM courses c WHERE c.enrolment_token = %s""",
        (student["id"], enrolment_token),
    ).fetchone()
    if not course:
        raise HTTPException(404, "Course enrolment link not found.")
    already_enrolled = course.pop("already_enrolled")
    return {"course": course, "already_enrolled": already_enrolled}


@router.post("/enrolments/{enrolment_token}")
def enrol_student(enrolment_token: str, request: Request, store: Database):
    student = auth.current_student(store, request)
    course = store.connection.execute(
        "SELECT id, code, name, term FROM courses WHERE enrolment_token = %s",
        (enrolment_token,),
    ).fetchone()
    if not course:
        raise HTTPException(404, "Course enrolment link not found.")
    store.connection.execute(
        """INSERT INTO student_enrolments (student_id, course_id)
           VALUES (%s, %s) ON CONFLICT (student_id, course_id) DO NOTHING""",
        (student["id"], course["id"]),
    )
    return {"course": course, "enrolled": True}
