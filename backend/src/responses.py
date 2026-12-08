from typing import Literal

from fastapi import HTTPException
from psycopg.types.json import Jsonb
from pydantic import Field

from backend.src.questions import InputModel
from backend.src.store import Store


class Answer(InputModel):
    question_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    selected_indices: list[int] = Field(min_length=1, max_length=4)
    confidence: Literal["low", "medium", "high"]
    clarification: str = Field(default="", max_length=2000)


class Submission(InputModel):
    id: str = Field(pattern=r"^[a-f0-9]{32}$")
    answers: list[Answer] = Field(min_length=1, max_length=20)


def _enrolled_course(store: Store, course_id: str, student_id: str) -> dict:
    course = store.connection.execute(
        """SELECT c.id, c.code, c.name, c.term, c.color FROM courses c
           JOIN student_enrolments e ON e.course_id = c.id
           WHERE c.id = %s AND e.student_id = %s""",
        (course_id, student_id),
    ).fetchone()
    if not course:
        raise HTTPException(403, "You must be enrolled in this course.")
    return course


def _published(store: Store, token: str, student_id: str, *, lock: bool = False) -> dict:
    row = store.connection.execute(
        """SELECT s.*, c.code AS course_code FROM question_sets s
           JOIN courses c ON c.id = s.course_id
           WHERE s.share_token = %s AND s.status = 'published'"""
        """ AND EXISTS (
               SELECT 1 FROM student_enrolments e
               WHERE e.course_id = s.course_id AND e.student_id = %s
           )"""
        + (" FOR SHARE OF s" if lock else ""),
        (token, student_id),
    ).fetchone()
    if not row:
        raise HTTPException(403, "You must be enrolled in this course to access this checkpoint.")
    return row


def has_review(store: Store, course_id: str, week: int, student_id: str) -> bool:
    """Whether the student has a written personal review for the week worth opening.

    Reviews are written for every enrolled student, so one for a student who answered nothing
    that week only says so, and is left out.
    """
    return bool(store.connection.execute(
        """SELECT 1 FROM student_insights i
           WHERE i.course_id = %s AND i.week = %s AND i.student_id = %s
             AND i.status IN ('completed', 'stale')
             AND EXISTS (
                 SELECT 1 FROM question_responses r
                 JOIN question_sets s ON s.id = r.question_set_id
                 WHERE r.student_id = i.student_id AND s.course_id = i.course_id
                   AND s.week = i.week AND s.status IN ('published', 'closed')
             )""",
        (course_id, week, student_id),
    ).fetchone())


def student_set(store: Store, token: str, student_id: str) -> dict:
    """A checkpoint opened from its link, with the state the student finds it in.

    state is open, already_submitted, closed or not_enrolled. Drafts and unknown links are 404.
    """
    row = store.connection.execute(
        """SELECT s.id, s.course_id, s.week, s.status, s.questions, s.closed_at,
                  c.code AS course_code, c.name AS course_name,
                  EXISTS (
                      SELECT 1 FROM student_enrolments e
                      WHERE e.course_id = s.course_id AND e.student_id = %s
                  ) AS enrolled
           FROM question_sets s JOIN courses c ON c.id = s.course_id
           WHERE s.share_token = %s AND s.status IN ('published', 'closed')""",
        (student_id, token),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Checkpoint not found.")
    base = {
        "week": row["week"],
        "course_code": row["course_code"],
        "course_name": row["course_name"],
        "already_submitted": False,
        "questions": [],
    }
    if not row["enrolled"]:
        return {**base, "state": "not_enrolled"}
    base["course_id"] = row["course_id"]
    base["question_set_id"] = row["id"]
    submitted = store.connection.execute(
        """SELECT created_at FROM question_responses
           WHERE question_set_id = %s AND student_id = %s
           ORDER BY created_at DESC LIMIT 1""",
        (row["id"], student_id),
    ).fetchone()
    if submitted:
        base.update(already_submitted=True, submitted_at=submitted["created_at"])
    if row["status"] == "closed":
        return {
            **base,
            "state": "closed",
            "submitted_at": submitted["created_at"] if submitted else None,
            "closed_at": row["closed_at"],
            "has_review": has_review(store, row["course_id"], row["week"], student_id),
        }
    if submitted:
        return {**base, "state": "already_submitted"}
    return {
        **base,
        "state": "open",
        "questions": [
            {key: q[key] for key in ("id", "concept", "type", "prompt", "options")}
            for q in row["questions"]
        ],
    }


def student_course_sets(store: Store, course_id: str, student_id: str) -> dict:
    """Checkpoints the student hasn't answered: open ones, and closed ones they missed."""
    course = _enrolled_course(store, course_id, student_id)
    sets = list(store.connection.execute(
        """SELECT s.id, s.week, s.difficulty, s.format, s.created_at, s.published_at,
                  s.closed_at, s.share_token, jsonb_array_length(s.questions) AS question_count,
                  CASE WHEN s.status = 'published' THEN 'open' ELSE 'missed' END AS state
           FROM question_sets s
           WHERE s.course_id = %s
             AND s.status IN ('published', 'closed')
             AND s.share_token IS NOT NULL
             AND NOT EXISTS (
                 SELECT 1 FROM question_responses r
                 WHERE r.question_set_id = s.id AND r.student_id = %s
             )
           ORDER BY s.week, s.created_at DESC, s.id""",
        (course_id, student_id),
    ))
    return {"course": course, "question_sets": sets}


def student_answered_course_sets(store: Store, course_id: str, student_id: str) -> dict:
    course = _enrolled_course(store, course_id, student_id)
    rows = store.connection.execute(
        """SELECT s.id, s.week, s.difficulty, s.format, s.created_at, s.status,
                  s.published_at, s.closed_at,
                  jsonb_array_length(s.questions) AS question_count,
                  r.created_at AS response_created_at
           FROM question_sets s
           JOIN question_responses r ON r.question_set_id = s.id
             AND r.student_id = %s
           WHERE s.course_id = %s
             AND r.created_at = (
                 SELECT MAX(r2.created_at)
                 FROM question_responses r2
                 WHERE r2.question_set_id = s.id AND r2.student_id = %s
             )
           ORDER BY s.week, r.created_at DESC, s.id""",
        (student_id, course_id, student_id),
    ).fetchall()
    return {
        "course": course,
        "question_sets": [{
            "id": row["id"],
            "week": row["week"],
            "difficulty": row["difficulty"],
            "format": row["format"],
            "created_at": row["created_at"],
            "question_count": row["question_count"],
            "response_created_at": row["response_created_at"],
            "status": row["status"],
            "published_at": row["published_at"],
            "closed_at": row["closed_at"],
        } for row in rows],
    }


def student_answered_set(
    store: Store, course_id: str, set_id: str, student_id: str
) -> dict:
    course = _enrolled_course(store, course_id, student_id)
    row = store.connection.execute(
        """SELECT s.id, s.week, s.difficulty, s.format, s.created_at,
                  s.questions, r.answers, r.created_at AS response_created_at
           FROM question_sets s
           JOIN question_responses r ON r.question_set_id = s.id
             AND r.student_id = %s
           WHERE s.id = %s AND s.course_id = %s
             AND r.created_at = (
                 SELECT MAX(r2.created_at)
                 FROM question_responses r2
                 WHERE r2.question_set_id = s.id AND r2.student_id = %s
             )""",
        (student_id, set_id, course_id, student_id),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Answered checkpoint not found.")
    answers = {answer["question_id"]: answer for answer in row["answers"]}
    return {
        "course": course,
        "id": row["id"],
        "week": row["week"],
        "difficulty": row["difficulty"],
        "format": row["format"],
        "created_at": row["created_at"],
        "response_created_at": row["response_created_at"],
        "questions": [
                {
                    "id": question["id"],
                    "concept": question["concept"],
                    "type": question["type"],
                    "prompt": question["prompt"],
                    "options": question["options"],
                    "selected_indices": answers[question["id"]]["selected_indices"],
                    "confidence": answers[question["id"]]["confidence"],
                    "clarification": answers[question["id"]].get("clarification", ""),
                }
                for question in row["questions"]
                if question["id"] in answers
        ],
    }


def submit(store: Store, token: str, submission: Submission, student_id: str) -> dict:
    with store.connection.transaction():
        row = _published(store, token, student_id, lock=True)
        questions = {q["id"]: q for q in row["questions"]}
        if len(submission.answers) != len(questions) or {
            a.question_id for a in submission.answers
        } != set(questions):
            raise HTTPException(422, "Answer every question exactly once.")
        answers = []
        for answer in submission.answers:
            question = questions[answer.question_id]
            selected = answer.selected_indices
            if (
                len(set(selected)) != len(selected)
                or any(i not in range(4) for i in selected)
                or (question["type"] == "mcq" and len(selected) != 1)
            ):
                raise HTTPException(422, "Select valid answer options for each question.")
            answers.append(
                {
                    **answer.model_dump(),
                    "is_correct": set(selected) == set(question["correct_indices"]),
                }
            )
        store.connection.execute(
            """INSERT INTO question_responses (id, question_set_id, student_id, answers)
               VALUES (%s, %s, %s, %s)
               ON CONFLICT (id) DO NOTHING""",
            (submission.id, row["id"], student_id, Jsonb(answers)),
        )
        saved = store.connection.execute(
            "SELECT question_set_id, student_id, answers FROM question_responses WHERE id = %s",
            (submission.id,),
        ).fetchone()
        if (
            saved["question_set_id"] != row["id"]
            or saved["student_id"] != student_id
            or saved["answers"] != answers
        ):
            raise HTTPException(409, "This submission was already saved. Reload to start another.")
    return {"id": submission.id, "submitted": True}
