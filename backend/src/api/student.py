from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response

from backend.src import auth, insights, responses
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
    up_next = list(store.connection.execute(
        """SELECT s.id, s.course_id, c.code AS course_code, c.name AS course_name,
                  c.color AS course_color, s.week, s.share_token, s.created_at, s.published_at,
                  jsonb_array_length(s.questions) AS question_count
           FROM question_sets s
           JOIN courses c ON c.id = s.course_id
           JOIN student_enrolments e ON e.course_id = s.course_id AND e.student_id = %s
           WHERE s.status = 'published' AND s.share_token IS NOT NULL
             AND NOT EXISTS (
                 SELECT 1 FROM question_responses r
                 WHERE r.question_set_id = s.id AND r.student_id = e.student_id
             )
           ORDER BY c.code, s.week, s.created_at, s.id""",
        (student["id"],),
    ))
    # Reviews for weeks the student answered nothing in are left out, as on the course page.
    recent_reviews = list(store.connection.execute(
        """SELECT i.course_id, c.code AS course_code, c.name AS course_name,
                  c.color AS course_color, i.week, i.status, i.generated_at
           FROM student_insights i
           JOIN courses c ON c.id = i.course_id
           JOIN student_enrolments e ON e.course_id = i.course_id AND e.student_id = i.student_id
           WHERE i.student_id = %s AND i.status IN ('completed', 'stale')
             AND EXISTS (
                 SELECT 1 FROM question_responses r
                 JOIN question_sets s ON s.id = r.question_set_id
                 WHERE r.student_id = i.student_id AND s.course_id = i.course_id
                   AND s.week = i.week AND s.status IN ('published', 'closed')
             )
           ORDER BY i.generated_at DESC, c.code, i.week
           LIMIT 5""",
        (student["id"],),
    ))
    return {
        "student": {key: student[key] for key in ("student_id", "name", "email")},
        "courses": courses,
        "up_next": up_next,
        "recent_reviews": recent_reviews,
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


@router.get("/courses/{course_id}/question-sets")
def student_course_question_sets(course_id: str, request: Request, store: Database):
    student = auth.current_student(store, request)
    return responses.student_course_sets(store, course_id, student["id"])


@router.get("/courses/{course_id}/answered-question-sets")
def student_answered_question_sets(course_id: str, request: Request, store: Database):
    student = auth.current_student(store, request)
    return responses.student_answered_course_sets(store, course_id, student["id"])


@router.get("/courses/{course_id}/answered-question-sets/{set_id}")
def student_answered_question_set(
    course_id: str, set_id: str, request: Request, store: Database
):
    student = auth.current_student(store, request)
    return responses.student_answered_set(store, course_id, set_id, student["id"])


@router.get("/courses/{course_id}/insights")
def student_insights(course_id: str, request: Request, store: Database):
    student = auth.current_student(store, request)
    return insights.student_summaries(store, course_id, student["id"])


@router.get("/courses/{course_id}/insights/{week}")
def student_insight_detail(course_id: str, week: int, request: Request, store: Database):
    student = auth.current_student(store, request)
    return insights.student_detail(store, course_id, week, student["id"])


@router.get("/question-sets/{token}")
def student_questions(token: str, request: Request, store: Database):
    student = auth.current_student(store, request)
    return responses.student_set(store, token, student["id"])


@router.post("/question-sets/{token}/responses", status_code=201)
def student_response(
    token: str, submission: responses.Submission, request: Request, store: Database
):
    student = auth.current_student(store, request)
    return responses.submit(store, token, submission, student["id"])
