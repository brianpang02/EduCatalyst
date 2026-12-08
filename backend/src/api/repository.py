from uuid import uuid4

from fastapi import HTTPException
from psycopg import sql

from backend.src import class_insights
from backend.src.api.schemas import CourseCreate, CourseUpdate
from backend.src.store import Store

COURSE_SELECT = """
    SELECT c.*,
        (SELECT COUNT(*) FROM documents d WHERE d.course = c.id) AS document_count,
        (SELECT COUNT(*) FROM documents d JOIN LATERAL (SELECT status FROM runs WHERE document_id = d.id ORDER BY revision DESC LIMIT 1) r ON TRUE
        WHERE d.course = c.id AND r.status IN ('needs_review', 'failed')) AS review_count
    FROM courses c
"""


def list_courses(store: Store, instructor_id: str) -> list[dict]:
    return list(store.connection.execute(
        COURSE_SELECT
        + """ WHERE c.id IN (SELECT course_id FROM course_instructors WHERE instructor_id = %s)
              ORDER BY c.created_at DESC, c.id""",
        (instructor_id,),
    ))


def get_course(store: Store, course_id: str) -> dict:
    row = store.connection.execute(COURSE_SELECT + " WHERE c.id = %s", (course_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Course not found.")
    return row


def create_course(store: Store, course: CourseCreate, instructor_id: str) -> dict:
    course_id = uuid4().hex
    enrolment_token = uuid4().hex
    with store.connection.transaction():
        # Serialize creation per instructor so simultaneous requests cannot create duplicates.
        if not store.connection.execute(
            "SELECT id FROM instructors WHERE id = %s FOR UPDATE", (instructor_id,)
        ).fetchone():
            raise HTTPException(404, "Instructor not found.")
        if store.connection.execute(
            """SELECT 1 FROM courses c JOIN course_instructors ci ON ci.course_id = c.id
               WHERE ci.instructor_id = %s AND c.code = %s AND c.term = %s""",
            (instructor_id, course.code, course.term),
        ).fetchone():
            raise HTTPException(409, "You already have a course with this code in this term.")
        store.connection.execute(
            """INSERT INTO courses
               (id, code, name, term, description, color, enrolment_token)
               VALUES (%s, %s, %s, %s, %s, %s, %s)""",
            (
                course_id,
                course.code,
                course.name,
                course.term,
                course.description,
                course.color,
                enrolment_token,
            ),
        )
        store.connection.execute(
            "INSERT INTO course_instructors (course_id, instructor_id) VALUES (%s, %s)",
            (course_id, instructor_id),
        )
    return get_course(store, course_id)


def update_course(
    store: Store, course_id: str, changes: CourseUpdate, instructor_id: str
) -> dict:
    # Only the fields sent are changed. CourseUpdate refuses an explicit null, as create does.
    fields = {key: value for key, value in changes.model_dump(exclude_unset=True).items()
              if value is not None}
    with store.connection.transaction():
        # Serialized with course creation, so an edit and a new course can't end up duplicates.
        if not store.connection.execute(
            "SELECT id FROM instructors WHERE id = %s FOR UPDATE", (instructor_id,)
        ).fetchone():
            raise HTTPException(404, "Instructor not found.")
        current = store.connection.execute(
            "SELECT code, term FROM courses WHERE id = %s FOR UPDATE", (course_id,)
        ).fetchone()
        if current is None:
            raise HTTPException(404, "Course not found.")
        code = fields.get("code", current["code"])
        term = fields.get("term", current["term"])
        if store.connection.execute(
            """SELECT 1 FROM courses c JOIN course_instructors ci ON ci.course_id = c.id
               WHERE ci.instructor_id = %s AND c.code = %s AND c.term = %s AND c.id <> %s""",
            (instructor_id, code, term, course_id),
        ).fetchone():
            raise HTTPException(409, "You already have a course with this code in this term.")
        if fields:
            store.connection.execute(
                sql.SQL("UPDATE courses SET {} WHERE id = %s").format(
                    sql.SQL(", ").join(
                        sql.SQL("{} = %s").format(sql.Identifier(key)) for key in fields
                    )
                ),
                (*fields.values(), course_id),
            )
    return get_course(store, course_id)


def delete_course(store: Store, course_id: str) -> None:
    with store.connection.transaction():
        get_course(store, course_id)
        store.connection.execute(
            """DELETE FROM runs WHERE document_id IN
            (SELECT id FROM documents WHERE course = %s)""",
            (course_id,),
        )
        store.connection.execute("DELETE FROM documents WHERE course = %s", (course_id,))
        store.connection.execute("DELETE FROM courses WHERE id = %s", (course_id,))


def delete_document(store: Store, course_id: str, document_id: str) -> None:
    with store.connection.transaction():
        row = store.connection.execute(
            "SELECT id FROM documents WHERE course = %s AND id = %s FOR UPDATE",
            (course_id, document_id),
        ).fetchone()
        if row is None:
            raise HTTPException(404, "Document not found in this course.")
        store.connection.execute("DELETE FROM runs WHERE document_id = %s", (document_id,))
        store.connection.execute("DELETE FROM documents WHERE id = %s", (document_id,))


def list_documents(store: Store, course_id: str) -> list[dict]:
    get_course(store, course_id)
    return [
        store.decode(row)
        for row in store.connection.execute(
            f"""SELECT {store.run_columns}, d.active_run_id, octet_length(r.original) AS size_bytes,
                   jsonb_array_length(r.extraction->'units') AS unit_count
        FROM documents d
        JOIN LATERAL (SELECT * FROM runs WHERE document_id = d.id ORDER BY revision DESC LIMIT 1) r ON TRUE
        WHERE d.course = %s ORDER BY r.created_at DESC, r.id""",
            (course_id,),
        )
    ]


def list_enrolments(store: Store, course_id: str) -> list[dict]:
    get_course(store, course_id)
    return list(store.connection.execute(
        """SELECT s.id, s.student_id, s.name, s.email, e.enrolled_at
           FROM student_enrolments e
           JOIN students s ON s.id = e.student_id
           WHERE e.course_id = %s
           ORDER BY s.name, s.student_id""",
        (course_id,),
    ))


def delete_enrolment(store: Store, course_id: str, student_id: str) -> None:
    with store.connection.transaction():
        get_course(store, course_id)
        row = store.connection.execute(
            """DELETE FROM student_enrolments
               WHERE course_id = %s AND student_id = %s
               RETURNING student_id""",
            (course_id, student_id),
        ).fetchone()
        if row is None:
            raise HTTPException(404, "Student enrolment not found.")
        # Results only count enrolled students, so every report in the course may now be off.
        class_insights.mark_course_stale(store, course_id)


def get_document(store: Store, course_id: str, document_id: str) -> dict:
    row = store.connection.execute(
        """SELECT r.id FROM documents d JOIN runs r ON r.document_id = d.id
        WHERE d.course = %s AND d.id = %s 
        ORDER BY r.revision DESC LIMIT 1""",
        (course_id, document_id),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "Document not found in this course.")
    run = store.get_run(row["id"])
    extraction = (store.get_extraction(row["id"]) if run["status"] in {"extracted", "needs_review"} else None)
    return {"run": run, "extraction": extraction}
