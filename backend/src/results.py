from fastapi import HTTPException

from backend.src.store import Store

CONFIDENCE = ("low", "medium", "high")


def _by_confidence() -> dict[str, int]:
    return dict.fromkeys(CONFIDENCE, 0)


def submissions(store: Store, course_id: str, set_id: str) -> list[dict]:
    # Each enrolled student's latest submission. Students removed from the course and
    # responses saved before student accounts existed are left out.
    return store.connection.execute(
        """SELECT DISTINCT ON (r.student_id) r.student_id, r.answers, r.created_at
           FROM question_responses r
           JOIN student_enrolments e ON e.student_id = r.student_id AND e.course_id = %s
           WHERE r.question_set_id = %s
           ORDER BY r.student_id, r.created_at DESC""",
        (course_id, set_id),
    ).fetchall()


def _source(row: dict) -> dict | None:
    """The slide quote the page shows. A quote code couldn't find is never presented as one."""
    detail = row["check_detail"] or {}
    checked = detail if detail.get("verified") else None
    # On a wrong option, the slide check looked for evidence itself and quotes it more directly.
    writer = row["writer_quote"]
    quoted = (writer or checked) if row["is_correct"] else (checked or writer)
    return {"quote": quoted["quote"], "location": quoted["location"]} if quoted else None


def analysis_rows(store: Store, set_id: str) -> dict[str, dict[int, dict]]:
    """The set's option_analysis rows, by question and option. Instructors only."""
    rows = store.connection.execute(
        """SELECT question_id, option_index, is_correct, statement, reasoning, why_wrong,
                  applies_when, proposed_statement, proposed_reasoning, slide_verdict,
                  writer_quote, check_detail, review_status, reviewed_at
           FROM option_analysis WHERE question_set_id = %s
           ORDER BY question_id, option_index""",
        (set_id,),
    ).fetchall()
    grouped: dict[str, dict[int, dict]] = {}
    for row in rows:
        grouped.setdefault(row["question_id"], {})[row["option_index"]] = {
            **row,
            "source": _source(row),
            "source_checked": row["slide_verdict"] != "not_checked",
        }
    return grouped


def checkpoint_results(store: Store, course_id: str, set_id: str) -> dict:
    question_set = store.connection.execute(
        """SELECT id, week, status, difficulty, format, created_at, published_at, closed_at,
                  questions
           FROM question_sets WHERE id = %s AND course_id = %s""",
        (set_id, course_id),
    ).fetchone()
    if not question_set:
        raise HTTPException(404, "Question set not found.")
    if question_set["status"] == "draft":
        raise HTTPException(409, "Publish this checkpoint to collect responses.")
    enrolled = store.connection.execute(
        "SELECT count(*) AS count FROM student_enrolments WHERE course_id = %s", (course_id,)
    ).fetchone()["count"]
    latest = submissions(store, course_id, set_id)
    analysis = analysis_rows(store, set_id)

    questions = {
        q["id"]: {
            "id": q["id"],
            "concept": q["concept"],
            "type": q["type"],
            "prompt": q["prompt"],
            "explanation": q["explanation"],
            "right_count": 0,
            "wrong_count": 0,
            "confidence": {"right": _by_confidence(), "wrong": _by_confidence()},
            "options": [
                {"text": text, "correct": index in q["correct_indices"],
                 "count": 0, "missed_count": 0, "confidence": _by_confidence(),
                 "analysis": analysis.get(q["id"], {}).get(index)}
                for index, text in enumerate(q["options"])
            ],
            "notes": [],
            "correct_indices": set(q["correct_indices"]),
        }
        for q in question_set["questions"]
    }
    overall = {"right": _by_confidence(), "wrong": _by_confidence()}
    total_correct = 0
    for submission in latest:
        for answer in submission["answers"]:
            question = questions.get(answer["question_id"])
            if not question:
                continue
            selected = set(answer["selected_indices"])
            correct = selected == question["correct_indices"]
            outcome = "right" if correct else "wrong"
            confidence = answer["confidence"]
            question[f"{outcome}_count"] += 1
            question["confidence"][outcome][confidence] += 1
            overall[outcome][confidence] += 1
            total_correct += correct
            for index in selected:
                question["options"][index]["count"] += 1
                question["options"][index]["confidence"][confidence] += 1
            for index in question["correct_indices"] - selected:
                question["options"][index]["missed_count"] += 1
            note = answer.get("clarification", "").strip()
            if note:
                question["notes"].append({
                    "text": note,
                    "selected_indices": sorted(selected),
                    "confidence": confidence,
                    "correct": correct,
                })

    for question in questions.values():
        del question["correct_indices"]
        # Wrong answers first, then the most confident, so likely misunderstandings lead.
        question["notes"].sort(
            key=lambda note: (note["correct"], -CONFIDENCE.index(note["confidence"]))
        )
    return {
        "id": question_set["id"],
        "week": question_set["week"],
        "status": question_set["status"],
        "difficulty": question_set["difficulty"],
        "format": question_set["format"],
        "created_at": question_set["created_at"],
        "published_at": question_set["published_at"],
        "closed_at": question_set["closed_at"],
        "question_count": len(questions),
        "enrolled_count": enrolled,
        "submitted_count": len(latest),
        "last_submitted_at": max((s["created_at"] for s in latest), default=None),
        "average_score": total_correct / len(latest) if latest else None,
        "confidence": overall,
        "questions": list(questions.values()),
    }
