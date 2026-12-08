"""The instructor's review of each option's misconception, on drafts only."""

from typing import Literal

from fastapi import HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field

from backend.src import results
from backend.src.store import Store


class ReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    action: Literal["reject", "restore"]


class OptionNote(BaseModel):
    """What the question form says about one option."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    why_wrong: str | None = Field(default=None, max_length=800)
    statement: str | None = Field(default=None, max_length=500)
    reasoning: str | None = Field(default=None, max_length=800)


def save_rows(
    store: Store, set_id: str, rows: list[dict], model: str, prompt_version: str | None
) -> None:
    for row in rows:
        store.connection.execute(
            """INSERT INTO option_analysis
               (question_set_id, question_id, option_index, is_correct, statement, reasoning,
                why_wrong, applies_when, proposed_statement, proposed_reasoning, model,
                prompt_version, writer_quote, slide_verdict, check_detail)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                set_id,
                row["question_id"],
                row["option_index"],
                row["is_correct"],
                row["statement"],
                row["reasoning"],
                row["why_wrong"],
                row["applies_when"],
                row["proposed_statement"],
                row["proposed_reasoning"],
                model,
                prompt_version,
                Jsonb(row["writer_quote"]) if row["writer_quote"] else None,
                row["slide_verdict"],
                Jsonb(row["check_detail"]) if row["check_detail"] else None,
            ),
        )


def _review_target(store: Store, course_id: str, set_id: str, question_id: str) -> dict:
    question_set = store.connection.execute(
        """SELECT status, questions FROM question_sets
           WHERE id = %s AND course_id = %s FOR UPDATE""",
        (set_id, course_id),
    ).fetchone()
    if not question_set:
        raise HTTPException(404, "Question set not found.")
    if not any(q["id"] == question_id for q in question_set["questions"]):
        raise HTTPException(404, "Question not found in this set.")
    return question_set


def review(
    store: Store,
    course_id: str,
    set_id: str,
    question_id: str,
    option_index: int,
    request: ReviewRequest,
    instructor_id: str,
) -> dict:
    with store.connection.transaction():
        target = _review_target(store, course_id, set_id, question_id)
        if target["status"] != "draft":
            raise HTTPException(409, "Misconceptions can only be changed on a draft.")
        row = store.connection.execute(
            """SELECT * FROM option_analysis
               WHERE question_set_id = %s AND question_id = %s AND option_index = %s FOR UPDATE""",
            (set_id, question_id, option_index),
        ).fetchone()
        if not row:
            raise HTTPException(404, "This option has no misconception record.")
        status = _apply(row, request.action)
        store.connection.execute(
            """UPDATE option_analysis
               SET review_status = %s, reviewed_by = %s, reviewed_at = CURRENT_TIMESTAMP
               WHERE question_set_id = %s AND question_id = %s AND option_index = %s""",
            (status, instructor_id, set_id, question_id, option_index),
        )
    return results.analysis_rows(store, set_id)[question_id][option_index]


def _apply(row: dict, action: str) -> str:
    """The review status an action leads to, refusing actions that don't fit the row."""
    if row["statement"] is None:
        raise HTTPException(409, "This option has no misconception to review.")
    if action == "reject":
        return "rejected"
    if row["review_status"] != "rejected":
        raise HTTPException(409, "Only a removed misconception can be restored.")
    unchanged = (
        row["statement"] == row["proposed_statement"]
        and row["reasoning"] == row["proposed_reasoning"]
    )
    return "proposed" if unchanged else "edited"


def _note_changes(row: dict, note: OptionNote, question_type: str) -> dict:
    """The columns a form's misconception fields change. The form leaves a removed idea blank."""
    if row["is_correct"] and question_type != "mrq":
        return {}
    statement, reasoning = note.statement or None, note.reasoning or None
    rejected = row["review_status"] == "rejected"
    if statement is None:
        if row["statement"] is None or rejected:
            return {}
        return {"review_status": "rejected"}
    if statement == row["statement"] and reasoning == row["reasoning"] and not rejected:
        return {}
    return {"statement": statement, "reasoning": reasoning, "review_status": "edited"}


def save_notes(
    store: Store,
    set_id: str,
    question_id: str,
    question_type: str,
    notes: list[OptionNote],
    instructor_id: str,
) -> None:
    rows = store.connection.execute(
        """SELECT * FROM option_analysis WHERE question_set_id = %s AND question_id = %s
           FOR UPDATE""",
        (set_id, question_id),
    ).fetchall()
    for row in rows:
        note = notes[row["option_index"]]
        changes = _note_changes(row, note, question_type)
        why_wrong = None if row["is_correct"] else note.why_wrong or None
        if why_wrong != row["why_wrong"]:
            changes["why_wrong"] = why_wrong
        if not changes:
            continue
        assignments = ", ".join(f"{column} = %s" for column in changes)
        store.connection.execute(
            f"""UPDATE option_analysis
                SET {assignments}, reviewed_by = %s, reviewed_at = CURRENT_TIMESTAMP
                WHERE question_set_id = %s AND question_id = %s AND option_index = %s""",
            (*changes.values(), instructor_id, set_id, question_id, row["option_index"]),
        )


def reset_after_edit(
    store: Store, set_id: str, question_id: str, correct_indices: list[int]
) -> None:
    """After a question edit: an option that changed side loses its idea, and quotes are cleared."""
    store.connection.execute(
        """UPDATE option_analysis SET
             statement = CASE WHEN is_correct = (option_index = ANY(%(correct)s))
                              THEN statement END,
             reasoning = CASE WHEN is_correct = (option_index = ANY(%(correct)s))
                              THEN reasoning END,
             why_wrong = CASE WHEN is_correct = (option_index = ANY(%(correct)s))
                              THEN why_wrong END,
             review_status = CASE WHEN is_correct = (option_index = ANY(%(correct)s))
                                  THEN review_status ELSE 'proposed' END,
             applies_when = CASE WHEN option_index = ANY(%(correct)s)
                                 THEN 'left_out' ELSE 'selected' END,
             is_correct = option_index = ANY(%(correct)s),
             slide_verdict = 'not_checked',
             check_detail = NULL,
             writer_quote = NULL
           WHERE question_set_id = %(set)s AND question_id = %(question)s""",
        {"correct": correct_indices, "set": set_id, "question": question_id},
    )
