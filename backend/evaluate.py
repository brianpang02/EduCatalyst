"""Evaluation for question drafts, the checkers and the weekly report.

See docs/evaluation_rubric.md.

Steps that call OpenAI print what they would do and stop unless given --spend-credits:

    python -m backend.evaluate baseline --course IS2103 --weeks 3,4,11 --count 5
    python -m backend.evaluate bad-keys --course IS2103 --week 4 --swap 3
    python -m backend.evaluate report-cases

These never call OpenAI:

    python -m backend.evaluate export --course IS2103 --weeks 3,4,11 --out ratings.csv
    python -m backend.evaluate kappa ratings.csv

Run from the repository root with: uv run --no-sync --env-file .env python -m backend.evaluate
"""

import argparse
import csv
import json
import logging
import os
import sys
import time
from uuid import uuid4

from psycopg.types.json import Jsonb

from backend.src import checker, class_insights, questions
from backend.src.store import Store

CRITERIA = ("false_claim", "specific", "sensible", "explains_option")
RATERS = ("a", "b")
EXPORT_COLUMNS = [
    "week", "set_id", "question_id", "question_number", "concept", "type", "prompt",
    "option_letter", "option_text", "marked_correct", "applies_when", "statement", "reasoning",
    "proposed_statement", "review_status", "slide_verdict", "writer_quote", "quote",
    "quote_verified", "location", "model", "prompt_version",
]
RATING_COLUMNS = [f"{rater}_{criterion}" for rater in RATERS for criterion in CRITERIA]
# Question writer, misconception writer and the two checks. Revisions and spares add to this.
CALLS_PER_QUESTION = 4
REPORT_CASES = {
    # Each question: type, correct options, and how many students made each selection.
    "did_well": [("mcq", [0], {(0,): 18, (1,): 1, (2,): 1})] * 3,
    "evenly_spread": [("mcq", [0], {(0,): 5, (1,): 5, (2,): 5, (3,): 5})] * 3,
    "one_clear_wrong_option": [
        ("mcq", [0], {(0,): 6, (1,): 13, (2,): 1}),
        ("mcq", [0], {(0,): 18, (1,): 1, (3,): 1}),
    ],
    "select_all_left_out": [
        ("mrq", [0, 1, 3], {(0, 1, 3): 8, (0, 3): 9, (0, 1): 3}),
        ("mcq", [0], {(0,): 18, (2,): 2}),
    ],
    "very_few_answers": [("mcq", [0], {(0,): 1, (1,): 1, (2,): 1})] * 2,
    "low_response": [("mcq", [0], {(0,): 2, (1,): 2})] * 2,
}
LOW_RESPONSE_ENROLMENT = 30


def _course(store: Store, code: str) -> str:
    rows = store.connection.execute(
        "SELECT id, term FROM courses WHERE UPPER(code) = %s", (code.upper(),)
    ).fetchall()
    if len(rows) != 1:
        raise SystemExit(f"Expected one course with the code {code}, found {len(rows)}.")
    return rows[0]["id"]


def _weeks(text: str) -> list[int]:
    return [int(part) for part in text.split(",") if part.strip()]


def _print_usage() -> None:
    usage = dict(checker.usage_totals)
    print(f"Checker tokens used by this process: {usage or 'none'}")


def export_rows(store: Store, course_id: str, weeks: list[int] | None = None) -> list[dict]:
    """Every option's analysis, one row each. It holds nothing about students."""
    sets = store.connection.execute(
        """SELECT id, week, questions, sources FROM question_sets
           WHERE course_id = %s AND (%s::int[] IS NULL OR week = ANY(%s::int[]))
           ORDER BY week, created_at, id""",
        (course_id, weeks, weeks),
    ).fetchall()
    rows = []
    for question_set in sets:
        analysis = store.connection.execute(
            "SELECT * FROM option_analysis WHERE question_set_id = %s", (question_set["id"],)
        ).fetchall()
        by_option = {(row["question_id"], row["option_index"]): row for row in analysis}
        for number, question in enumerate(question_set["questions"], start=1):
            for index, text in enumerate(question["options"]):
                row = by_option.get((question["id"], index))
                if not row:
                    continue
                detail = row["check_detail"] or {}
                rows.append({
                    "week": question_set["week"],
                    "set_id": question_set["id"],
                    "question_id": question["id"],
                    "question_number": number,
                    "concept": question["concept"],
                    "type": question["type"],
                    "prompt": question["prompt"],
                    "option_letter": chr(65 + index),
                    "option_text": text,
                    "marked_correct": index in question["correct_indices"],
                    "applies_when": row["applies_when"],
                    "statement": row["statement"],
                    "reasoning": row["reasoning"],
                    "proposed_statement": row["proposed_statement"],
                    "review_status": row["review_status"],
                    "slide_verdict": row["slide_verdict"],
                    "writer_quote": (row["writer_quote"] or {}).get("quote"),
                    "quote": detail.get("quote"),
                    "quote_verified": detail.get("verified"),
                    "location": detail.get("location"),
                    "model": row["model"],
                    "prompt_version": row["prompt_version"],
                })
    return rows


def write_export(rows: list[dict], handle) -> None:
    writer = csv.DictWriter(handle, fieldnames=[*EXPORT_COLUMNS, *RATING_COLUMNS])
    writer.writeheader()
    writer.writerows(rows)


def cohen_kappa(first: list[str], second: list[str]) -> float | None:
    """Agreement beyond chance between two raters. None when there's nothing to compare."""
    if len(first) != len(second) or not first:
        return None
    total = len(first)
    observed = sum(a == b for a, b in zip(first, second, strict=True)) / total
    labels = set(first) | set(second)
    expected = sum((first.count(label) / total) * (second.count(label) / total) for label in labels)
    if expected == 1:
        return 1.0
    return (observed - expected) / (1 - expected)


def _read_ratings(path: str) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def kappa_table(rows: list[dict]) -> dict[str, dict]:
    results = {}
    for criterion in CRITERIA:
        pairs = [
            (row.get(f"a_{criterion}", "").strip().lower(),
             row.get(f"b_{criterion}", "").strip().lower())
            for row in rows
        ]
        pairs = [pair for pair in pairs if pair[0] and pair[1]]
        results[criterion] = {
            "pairs": len(pairs),
            "kappa": cohen_kappa([a for a, _ in pairs], [b for _, b in pairs]),
        }
    return results


def baseline(store: Store, code: str, weeks: list[int], count: int, spend: bool) -> list[str]:
    print(f"Would generate {len(weeks)} drafts of {count} questions and check them: "
          f"{len(weeks)} planner calls and about {len(weeks) * count * CALLS_PER_QUESTION} agent "
          "calls, plus any retries, revisions and spares.")
    if not spend:
        print("Nothing was sent. Add --spend-credits to run this.")
        return []
    course_id = _course(store, code)
    set_ids = []
    for week in weeks:
        started = time.monotonic()
        draft = questions.generate(
            store, course_id, questions.GenerateRequest(week=week, count=count)
        )
        print(f"Week {week}: draft {draft['id']} finished in {time.monotonic() - started:.0f}s, "
              f"with {draft['blocked_count']} question(s) short.")
        set_ids.append(draft["id"])
    _print_usage()
    return set_ids


def move_keys(items: list[dict], swap: int) -> tuple[list[dict], set[str]]:
    """A copy of the questions in memory, with some answer keys moved to a wrong option."""
    moved, seeded = [], set()
    for position, question in enumerate(items):
        if position < swap and question["type"] == "mcq":
            wrong = next(i for i in range(4) if i not in question["correct_indices"])
            question = {**question, "correct_indices": [wrong]}
            seeded.add(question["id"])
        moved.append(question)
    return moved, seeded


def blocked_counts(items: list[dict], seeded: set[str], sources: list[dict]) -> dict[str, int]:
    """How many of each kind of question the blind slide check blocks. Saves nothing."""
    counts = {"seeded_blocked": 0, "seeded_missed": 0, "good_blocked": 0, "good_passed": 0}
    checks = checker.in_parallel(lambda question: checker.slide_check(question, sources), items)
    for question, verdicts in zip(items, checks, strict=True):
        blocked = bool(checker.block_reasons(question, verdicts))
        if question["id"] in seeded:
            counts["seeded_blocked" if blocked else "seeded_missed"] += 1
        else:
            counts["good_blocked" if blocked else "good_passed"] += 1
    return counts


def bad_keys(store: Store, code: str, week: int, swap: int, spend: bool) -> None:
    course_id = _course(store, code)
    source = store.connection.execute(
        """SELECT id, questions, sources FROM question_sets
           WHERE course_id = %s AND week = %s ORDER BY created_at DESC LIMIT 1""",
        (course_id, week),
    ).fetchone()
    if not source:
        raise SystemExit(f"Week {week} has no question set to use.")
    print(f"Would move up to {swap} answer keys of set {source['id']} in memory and run the slide "
          f"check: {len(source['questions'])} calls, plus retries.")
    if not spend:
        print("Nothing was sent. Add --spend-credits to run this.")
        return
    items, seeded = move_keys(source["questions"], swap)
    print(json.dumps(blocked_counts(items, seeded, source["sources"]), indent=1))
    _print_usage()


def add_report_case(store: Store, name: str) -> str:
    """A temporary course whose class matches one edge case. Everything in it is made up."""
    cases = REPORT_CASES[name]
    course_id = uuid4().hex
    store.connection.execute(
        """INSERT INTO courses (id, code, name, term, description, enrolment_token)
           VALUES (%s, %s, %s, 'Evaluation', %s, %s)""",
        (course_id, f"E{course_id[:8]}".upper(), f"Evaluation: {name}",
         "Made-up data for evaluation.", uuid4().hex),
    )
    respondents = max(sum(tally.values()) for _, _, tally in cases)
    enrolled = LOW_RESPONSE_ENROLMENT if name == "low_response" else respondents
    students = []
    for _ in range(enrolled):
        student_id = uuid4().hex
        store.connection.execute(
            """INSERT INTO students (id, student_id, name, email, password_hash)
               VALUES (%s, %s, 'Synthetic student', %s, 'not-a-login')""",
            (student_id, student_id[:12], f"{student_id}@evaluation.invalid"),
        )
        store.connection.execute(
            "INSERT INTO student_enrolments (student_id, course_id) VALUES (%s, %s)",
            (student_id, course_id),
        )
        students.append(student_id)
    items, answers = [], {student: [] for student in students}
    for number, (kind, correct, tally) in enumerate(cases, start=1):
        question_id = uuid4().hex
        items.append({
            "id": question_id,
            "concept": f"Concept {number}",
            "type": kind,
            "prompt": f"Synthetic question {number}. Which option is right?",
            "options": [f"Option {letter} of question {number}" for letter in "ABCD"],
            "correct_indices": correct,
            "explanation": "Synthetic explanation.",
            "source_ids": ["s1"],
        })
        selections = [selection for selection, amount in tally.items() for _ in range(amount)]
        for student, selection in zip(students, selections, strict=False):
            answers[student].append({
                "question_id": question_id, "selected_indices": list(selection),
                "confidence": "medium", "clarification": "",
                "is_correct": set(selection) == set(correct),
            })
    set_id = uuid4().hex
    source = {"id": "s1", "filename": "Synthetic.pdf", "text": "Synthetic excerpt.",
              "references": []}
    store.connection.execute(
        """INSERT INTO question_sets (id, course_id, week, difficulty, format, status, model,
               questions, sources, source_count, share_token)
           VALUES (%s, %s, 1, 'medium', 'mixed', 'closed', 'synthetic', %s, %s, 1, %s)""",
        (set_id, course_id, Jsonb(items), Jsonb([source]), uuid4().hex),
    )
    for student, given in answers.items():
        if given:
            store.connection.execute(
                """INSERT INTO question_responses (id, question_set_id, student_id, answers)
                   VALUES (%s, %s, %s, %s)""",
                (uuid4().hex, set_id, student, Jsonb(given)),
            )
    return course_id


def remove_report_case(store: Store, course_id: str) -> None:
    store.connection.execute(
        """DELETE FROM students WHERE id IN
           (SELECT student_id FROM student_enrolments WHERE course_id = %s)
           AND email LIKE %s""",
        (course_id, "%@evaluation.invalid"),
    )
    store.connection.execute("DELETE FROM courses WHERE id = %s", (course_id,))


def report_cases(store: Store, spend: bool) -> None:
    print(f"Would write and review a report for {len(REPORT_CASES)} synthetic classes: "
          f"{len(REPORT_CASES) * 2} calls, plus retries.")
    model = os.environ.get("OPENAI_INSIGHT_MODEL", "").strip()
    for name in REPORT_CASES:
        course_id = add_report_case(store, name)
        try:
            numbers, excerpts = class_insights.build_numbers(store, course_id, 1)
            print(f"{name}: {numbers['responded_count']} of {numbers['enrolled_count']} responded, "
                  f"{numbers['percent_correct']}% correct.")
            if spend:
                data = class_insights._for_ai(numbers, excerpts)
                draft = class_insights._write(model, data, numbers)
                _, report = class_insights._review(model, data, numbers, draft)
                print(json.dumps(report.model_dump(), indent=1))
        finally:
            remove_report_case(store, course_id)
    if not spend:
        print("Nothing was sent. Add --spend-credits to run this.")


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    steps = parser.add_subparsers(dest="step", required=True)

    step = steps.add_parser("export", help="Write misconceptions and check results to a CSV.")
    step.add_argument("--course", required=True)
    step.add_argument("--weeks", type=_weeks)
    step.add_argument("--out", required=True)
    step = steps.add_parser("kappa", help="Agreement between raters, from a filled-in CSV.")
    step.add_argument("ratings")
    step = steps.add_parser("baseline", help="Generate and check drafts. Uses credits.")
    step.add_argument("--course", required=True)
    step.add_argument("--weeks", type=_weeks, required=True)
    step.add_argument("--count", type=int, default=5)
    step.add_argument("--spend-credits", action="store_true")
    step = steps.add_parser("bad-keys", help="Check wrong answer keys in memory. Uses credits.")
    step.add_argument("--course", required=True)
    step.add_argument("--week", type=int, required=True)
    step.add_argument("--swap", type=int, default=3)
    step.add_argument("--spend-credits", action="store_true")
    step = steps.add_parser("report-cases", help="Report on synthetic classes. Uses credits.")
    step.add_argument("--spend-credits", action="store_true")
    args = parser.parse_args()

    if args.step == "kappa":
        print(json.dumps(kappa_table(_read_ratings(args.ratings)), indent=1))
        return
    store = Store()
    try:
        if args.step == "export":
            rows = export_rows(store, _course(store, args.course), args.weeks)
            with open(args.out, "w", newline="", encoding="utf-8") as handle:
                write_export(rows, handle)
            print(f"Wrote {len(rows)} rows to {args.out}.")
        elif args.step == "baseline":
            baseline(store, args.course, args.weeks, args.count, args.spend_credits)
        elif args.step == "bad-keys":
            bad_keys(store, args.course, args.week, args.swap, args.spend_credits)
        else:
            report_cases(store, args.spend_credits)
    finally:
        store.close()


if __name__ == "__main__":
    sys.exit(main())
