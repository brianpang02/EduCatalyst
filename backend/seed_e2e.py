# ruff: noqa: E501
"""Adds every state the app can show on top of the IS4401 sample course, for end-to-end tests.

Run from the repository root after seed_sample, against an end-to-end test database only:
    uv run --no-sync --env-file <e2e env> python -m backend.seed_sample
    uv run --no-sync --env-file <e2e env> python -m backend.seed_e2e

It refuses to run unless the database name contains "e2e", so it never touches real data. It needs
no OpenAI key: documents, chunks, drafts and reviews are written straight to the database, with
made-up embedding vectors of the right size. Running it again removes what it added and adds it
again, so it is safe to repeat.

What it adds, all for instructor@educatalyst.local:
- IS4401: lecture files for weeks 1 to 7 (two in week 6), a tutorial, a reading, a syllabus, a
  rubric and an "other" file; week 8 lecture still processing; week 9 one lecture needing review
  and one failed. Week 6 gets a closed checkpoint beside the live one, week 7 a draft to review.
  Week 3 gets personal reviews, week 4's class report is out of date, week 5 has none.
  Schedules: week 7 completed, week 8 scheduled, week 9 failed.
- IS3221 with one ready lecture in week 1 and no checkpoint, and IS4250, a brand-new empty course.
- e2e.outsider@demo.educatalyst.local, enrolled in IS3221 only, never in IS4401.
Fixed share and enrolment tokens below let tests open checkpoints and enrolment links directly.
"""
import hashlib
import json
import math
import random
import sys
from datetime import UTC, datetime, timedelta
from pathlib import PurePosixPath
from uuid import NAMESPACE_URL, uuid5

from psycopg.types.json import Jsonb

from backend import seed_sample
from backend.src import auth, class_insights
from backend.src.class_insights import Report
from backend.src.embeddings import CHUNKING_CONFIG, EMBEDDING_DIMENSIONS, EMBEDDING_MODEL
from backend.src.models import PIPELINE_VERSION
from backend.src.store import Store

MODEL = "hand-written sample"
STUDENT_DOMAIN = seed_sample.STUDENT_DOMAIN
OUTSIDER_EMAIL = f"e2e.outsider@{STUDENT_DOMAIN}"
OUTSIDER_MATRIC = "A0300001E"
NO_WEEK6_NAME = "Zoe Quek"        # enrolled in IS4401, answers nothing in week 6
ANSWERED_LIVE_NAME = "Benjamin Tan"  # has already answered the live week 6 checkpoint
REVIEW_NAME = "Aisha Rahman"      # has a week 3 personal review with findings
IS3221 = {"id": uuid5(NAMESPACE_URL, "educatalyst-e2e/course/IS3221").hex, "code": "IS3221",
          "name": "Enterprise Systems Analytics", "color": "gold",
          "description": "How enterprise systems capture business data, and how to analyse it."}
IS4250 = {"id": uuid5(NAMESPACE_URL, "educatalyst-e2e/course/IS4250").hex, "code": "IS4250",
          "name": "Healthcare Analytics", "color": "rose", "description": ""}


def token(prefix: str, number: int) -> str:
    """A readable 32-character hex token, such as e2e000…0601 for week 6, checkpoint 1."""
    return f"{prefix}{number:0{32 - len(prefix)}d}"


ENROLMENT_TOKENS = {"IS4401": token("e2ec", 4401), "IS3221": token("e2ec", 3221),
                    "IS4250": token("e2ec", 4250)}


def share_token(week: int, position: int) -> str:
    return token("e2e", week * 100 + position)


def hex_id(*parts) -> str:
    return uuid5(NAMESPACE_URL, "educatalyst-e2e/" + "/".join(str(part) for part in parts)).hex


def fake_embedding(seed: str) -> str:
    rng = random.Random(seed)
    vector = [rng.gauss(0, 1) for _ in range(EMBEDDING_DIMENSIONS)]
    norm = math.sqrt(sum(value * value for value in vector))
    return json.dumps([round(value / norm, 6) for value in vector])


# Lecture pages by week: (page, text). Weeks 1 to 6 reuse the sample's slide excerpts, so the
# excerpts on the sample checkpoints match chunks in the uploaded lectures.
def sample_pages(sources: list[dict]) -> list[tuple[int, str, str]]:
    return [(item["references"][0]["locator"]["page"], item["text"], item["id"]) for item in sources]


WEEK7_PAGES = [
    (3, "An LLM agent is a system that uses a language model to decide which actions to take. The core parts are planning, memory and tool use."),
    (5, "Planning: the agent breaks a goal into smaller steps and decides what to do next. Reflection lets it critique and refine earlier steps."),
    (6, "A fixed rule table is not an agent. Agents choose their next action from the model's output rather than from hard-coded rules."),
    (8, "ReAct interleaves reasoning traces and actions: the model writes a thought, takes an action such as a search, reads the observation, and repeats."),
    (10, "Tool use: the model outputs a structured call, such as a function name and arguments. The application code runs the tool and returns the result to the model."),
    (11, "The model never executes code itself. It only produces text that describes the call it wants made."),
    (13, "Short-term memory is the context of the current conversation. Long-term memory is kept in an external store, such as a vector database, and retrieved when needed."),
    (15, "Multi-agent systems split work between agents with different roles, such as a planner, a researcher and a critic."),
    (17, "Failure modes: agents can loop, call the wrong tool, or act on a hallucinated observation. Limit steps and log every action."),
    (19, "Evaluating agents: measure task success, number of steps, cost per task and how often a human has to step in."),
    (21, "Guardrails: give agents the least privilege they need. Ask for confirmation before irreversible actions such as payments or deletions."),
]
# Recap slides at the end repeat the main points, which takes week 7 past the 20-excerpt cap.
WEEK7_PAGES += [(page + 20, f"Recap: {text}") for page, text in WEEK7_PAGES]

WEEK6_PART2_PAGES = [
    (2, "RLHF in practice: collect prompts, sample several responses, and ask people to rank them."),
    (4, "A reward model learns to score responses from the human preference rankings."),
    (6, "The policy is then tuned with reinforcement learning to maximise the reward, with a penalty for drifting far from the original model."),
]
IS3221_PAGES = [
    (2, "Enterprise resource planning (ERP) systems integrate finance, supply chain and human resources data in one database."),
    (5, "Process mining reconstructs how a business process really runs from the event logs an ERP system records."),
    (7, "A dashboard should answer a decision someone has to make, not show every number the system holds."),
]

# (filename, kind, week, status, pages or None, days ago, size in bytes)
IS4401_DOCUMENTS = [
    ("IS4401 Syllabus.pdf", "syllabus", None, "extracted", [(1, "IS4401 covers language models, attention, Transformers, LLMs and prompting, retrieval-augmented generation, fine-tuning and agents. Weekly checkpoints count towards participation.")], 60, 182_000),
    ("Lecture 1 Language Models.pdf", "lecture", 1, "extracted", "w1", 49, 2_310_000),
    ("Lecture 2 Decoding and Attention.pdf", "lecture", 2, "extracted", "w2", 42, 3_120_000),
    ("Tutorial 2 Decoding Strategies.md", "tutorial", 2, "extracted", [(1, "Work through greedy decoding, top-k and nucleus sampling on the example distribution. Compare how temperature changes each.")], 41, 6_400),
    ("Lecture 3 Transformers.pdf", "lecture", 3, "extracted", "w3", 35, 2_870_000),
    ("Reading Attention Is All You Need.pdf", "reading", 3, "extracted", [(1, "We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely.")], 35, 2_150_000),
    ("Lecture 4 LLMs and Prompting.pdf", "lecture", 4, "extracted", "w4", 28, 4_020_000),
    ("Lecture 5 Retrieval-Augmented Generation.pdf", "lecture", 5, "extracted", "w5", 21, 3_640_000),
    ("Lecture 6 Fine-tuning.pdf", "lecture", 6, "extracted", "w6", 14, 2_980_000),
    ("Lecture 6 Part 2 RLHF in Practice.pdf", "lecture", 6, "extracted", WEEK6_PART2_PAGES, 13, 1_240_000),
    ("Group Project Rubric.pdf", "rubric", None, "extracted", [(1, "Problem framing 20%, prototype 40%, evaluation 25%, presentation 15%.")], 30, 96_000),
    ("Lecture 7 LLM Agents.pdf", "lecture", 7, "extracted", WEEK7_PAGES, 6, 3_380_000),
    ("Course Logistics.txt", "other", None, "extracted", [(1, "Lectures are on Mondays at 10 am. Checkpoints open at the end of each lecture and close before the next one.")], 59, 1_900),
    ("Lecture 8 Multimodal Models.pdf", "lecture", 8, "processing", None, 0, 2_760_000),
    ("Week 9 Notes.txt", "lecture", 9, "needs_review", None, 1, 3),
    ("Lecture 9 Evaluation and Safety.pdf", "lecture", 9, "failed", None, 1, 1_870_000),
]
FAILED_ERROR = ("RuntimeError: OpenAI extraction failed (APIConnectionError). "
                "Check the API key, model access, connection, and quota, then retry.")
EMPTY_WARNING = "The document is empty or contains only whitespace."


def guard(store: Store) -> None:
    name = store.connection.execute("SELECT current_database() AS name").fetchone()["name"]
    if "e2e" not in name:
        raise SystemExit(f"Refusing to seed {name!r}: seed_e2e only runs on a database whose name contains 'e2e'.")


def find_sample(store: Store) -> tuple[str, str]:
    row = store.connection.execute(
        "SELECT id FROM courses WHERE code = %s AND description = %s",
        (seed_sample.COURSE_CODE, seed_sample.DESCRIPTION),
    ).fetchone()
    if not row:
        raise SystemExit("Run python -m backend.seed_sample first.")
    instructor = store.connection.execute(
        "SELECT id FROM instructors WHERE LOWER(email) = %s", (seed_sample.INSTRUCTOR_EMAIL,)
    ).fetchone()
    return row["id"], instructor["id"]


def has_column(store: Store, table: str, column: str) -> bool:
    """Columns other branches may add; filled in only when they exist."""
    return bool(store.connection.execute(
        "SELECT 1 FROM information_schema.columns WHERE table_name = %s AND column_name = %s",
        (table, column),
    ).fetchone())


def remove(store: Store, course: str) -> None:
    connection = store.connection
    connection.execute("DELETE FROM courses WHERE id = ANY(%s)", ([IS3221["id"], IS4250["id"]],))
    # Documents have no foreign key to courses, so a course deleted by seed_sample leaves them behind.
    documents = """SELECT id FROM documents WHERE course = %s OR course = ANY(%s)
                   OR course NOT IN (SELECT id FROM courses)"""
    params = (course, [IS3221["id"], IS4250["id"]])
    connection.execute(f"DELETE FROM runs WHERE document_id IN ({documents})", params)
    connection.execute(f"DELETE FROM documents WHERE id IN ({documents})", params)
    connection.execute("DELETE FROM students WHERE LOWER(email) = %s", (OUTSIDER_EMAIL,))
    connection.execute(
        "DELETE FROM question_sets WHERE course_id = %s AND id = ANY(%s)",
        (course, [hex_id("set", 6, "closed"), hex_id("set", 7, "draft")]),
    )
    for table in ("quiz_schedules", "student_insights", "insight_generation_jobs"):
        connection.execute(f"DELETE FROM {table} WHERE course_id = %s", (course,))
    connection.execute("DELETE FROM class_insights WHERE course_id = %s AND week = 4", (course,))


def student_id(store: Store, name: str) -> str:
    email = f"{name.lower().replace(' ', '.')}@{STUDENT_DOMAIN}"
    return store.connection.execute(
        "SELECT id FROM students WHERE LOWER(email) = %s", (email,)
    ).fetchone()["id"]


def add_course(store: Store, course: dict, instructor: str, created: datetime) -> None:
    store.connection.execute(
        """INSERT INTO courses (id, code, name, term, description, color, enrolment_token, created_at)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
        (course["id"], course["code"], course["name"], seed_sample.COURSE_TERM, course["description"],
         course["color"], ENROLMENT_TOKENS[course["code"]], created),
    )
    store.connection.execute(
        "INSERT INTO course_instructors (course_id, instructor_id) VALUES (%s, %s)",
        (course["id"], instructor),
    )


def original_bytes(filename: str, pages, size: int) -> bytes:
    if filename.endswith((".md", ".txt")):
        if not pages:
            return b"  \n"
        return "\n\n".join(text for _, text, *_ in pages).encode()
    header = f"%PDF-1.4\n% EduCatalyst end-to-end sample: {filename}\n".encode()
    return header + b"0" * max(0, size - len(header))


def add_document(store: Store, course: str, filename: str, kind: str, week, status: str, pages,
                 created: datetime, size: int) -> dict[str, dict]:
    """Writes a document and its run as the ingestion would. Returns its chunks as draft sources, by key."""
    document = hex_id("document", course, filename)
    run = hex_id("run", course, filename)
    content = original_bytes(filename, pages, size)
    digest = hashlib.sha256(content).hexdigest()
    metadata = {"course": course, "key": filename, "title": PurePosixPath(filename).stem,
                "kind": kind, "week": week}
    options = {"dpi": 150, "max_pages": 500}
    text_file = filename.endswith((".md", ".txt"))
    units = [
        {"id": f"section-{page:04d}" if text_file else f"page-{page:04d}",
         "kind": ("section" if filename.endswith(".md") else "text") if text_file else "page",
         "text": text,
         "locator": {"line_start": page, "line_end": page} if text_file else {"page": page, "page_label": str(page)},
         "method": "llm", "title": None, "heading_path": [], "llm_model": MODEL, "warnings": [],
         "needs_review": False}
        for page, text, *_ in pages or []
    ]
    extraction = None
    if status in {"extracted", "needs_review"}:
        extraction = {
            "schema_version": 1, "pipeline_version": PIPELINE_VERSION, "packages": {},
            "run_id": run, "document_id": document, "revision": 1, "metadata": metadata,
            "options": options, "source": {"filename": filename, "sha256": digest},
            "status": status, "chunking": {**CHUNKING_CONFIG, "count": len(units)},
            "units": units, "warnings": [] if units else [EMPTY_WARNING],
        }
    store.connection.execute(
        "INSERT INTO documents (id, course, source_key, active_run_id) VALUES (%s, %s, %s, %s)",
        (document, course, filename, run if status == "extracted" else None),
    )
    store.connection.execute(
        """INSERT INTO runs (id, document_id, revision, fingerprint, status, created_at, metadata,
               options, sha256, filename, error, extraction, original)
           VALUES (%s, %s, 1, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
        (run, document, hashlib.sha256(f"{digest}{filename}".encode()).hexdigest(), status,
         created, Jsonb(metadata), Jsonb(options), digest, filename,
         FAILED_ERROR if status == "failed" else None, Jsonb(extraction) if extraction else None,
         content),
    )
    sources = {}
    for ordinal, (unit, page_item) in enumerate(zip(units, pages or [], strict=False)):
        chunk = hex_id("chunk", course, filename, ordinal)
        reference = {"unit_id": unit["id"], "start_char": 0, "end_char": len(unit["text"])}
        store.connection.execute(
            """INSERT INTO chunks (id, run_id, ordinal, text, sources, embedding_model, embedding)
               VALUES (%s, %s, %s, %s, %s, %s, %s::public.vector)""",
            (chunk, run, ordinal, unit["text"], Jsonb([reference]), EMBEDDING_MODEL,
             fake_embedding(chunk)),
        )
        # The key is the sample's excerpt id when there is one, else the page number.
        key = page_item[2] if len(page_item) > 2 else page_item[0]
        sources[key] = {"id": chunk, "text": unit["text"], "run_id": run, "filename": filename,
                        "references": [{**reference, "locator": unit["locator"]}]}
    return sources


def add_documents(store: Store, course: str, now: datetime) -> dict[int, dict]:
    excerpts = {"w1": seed_sample.WEEK1_SOURCES, "w2": seed_sample.WEEK2_SOURCES,
                "w3": seed_sample.WEEK3_SOURCES, "w4": seed_sample.WEEK4_SOURCES,
                "w5": seed_sample.WEEK5_SOURCES, "w6": seed_sample.WEEK6_SOURCES}
    lectures: dict[int, dict] = {}
    for filename, kind, week, status, pages, days, size in IS4401_DOCUMENTS:
        if isinstance(pages, str):
            pages = sample_pages(excerpts[pages])
        sources = add_document(store, course, filename, kind, week, status, pages,
                               now - timedelta(days=days, hours=2), size)
        if kind == "lecture" and status == "extracted":
            lectures.setdefault(week, {}).update(sources)
    return lectures


def answer(rng: random.Random, question: dict, right: bool) -> dict:
    correct = question["correct_indices"]
    if right:
        chosen = list(correct)
    elif question["type"] == "mrq":
        # A choose-all answer goes wrong by leaving out a correct option or adding a wrong one.
        wrong = [i for i in range(4) if i not in correct]
        chosen = correct[:-1] if rng.random() < 0.5 else sorted([*correct, rng.choice(wrong)])
    else:
        chosen = [rng.choice([i for i in range(4) if i not in correct])]
    confidence = rng.choices(("high", "medium", "low"), (0.45, 0.4, 0.15) if right else (0.2, 0.4, 0.4))[0]
    return {"question_id": question["id"], "selected_indices": chosen, "confidence": confidence,
            "clarification": "", "is_correct": set(chosen) == set(correct)}


def week6_closed(store: Store, course: str, lectures: dict, now: datetime) -> list[str]:
    """A closed checkpoint in week 6 before the live one, so the week shows both."""
    sources = [lectures[6][key] for key in ("w6s1", "w6s2", "w6s4")] + [lectures[6][4]]
    questions = [
        {"concept": "Reward models", "type": "mcq",
         "prompt": "In RLHF, what does the reward model learn from?",
         "options": ["Human rankings of which response is better", "The pre-training corpus",
                     "The tokenizer's vocabulary", "Logs of retrieved documents"],
         "correct_indices": [0], "explanation": "The reward model learns to score responses from human preference rankings.",
         "source_ids": [sources[3]["id"]]},
        {"concept": "Catastrophic forgetting", "type": "mcq",
         "prompt": "What is a risk of fully fine-tuning a model on a narrow dataset?",
         "options": ["The tokenizer is rebuilt", "Its general ability degrades as it narrows to the domain",
                     "Inference becomes free", "It stops accepting long prompts"],
         "correct_indices": [1], "explanation": "Catastrophic forgetting: general ability degrades as the model focuses on its tuned domain.",
         "source_ids": [sources[1]["id"]]},
        {"concept": "LoRA advantages", "type": "mrq",
         "prompt": "Which are advantages of LoRA? Choose all that apply.",
         "options": ["It matches or exceeds the fine-tuning baseline", "It can be merged into the base weights, adding no latency",
                     "It retrains every weight in the model", "It only works on encoder models"],
         "correct_indices": [0, 1], "explanation": "LoRA matches full fine-tuning and its update merges into the base weights.",
         "source_ids": [sources[2]["id"]]},
    ]
    for question in questions:
        question["id"] = hex_id("question", 6, question["concept"])
    set_id = hex_id("set", 6, "closed")
    created = now - timedelta(days=4)
    store.connection.execute(
        """INSERT INTO question_sets (id, course_id, week, difficulty, format, status, model,
               questions, sources, source_count, share_token, created_at)
           VALUES (%s, %s, 6, 'easy', 'mixed', 'closed', %s, %s, %s, %s, %s, %s)""",
        (set_id, course, MODEL, Jsonb(questions), Jsonb(sources), len(sources),
         share_token(6, 1), created),
    )
    rng = random.Random(6)
    skip = student_id(store, NO_WEEK6_NAME)
    enrolled = [row["student_id"] for row in store.connection.execute(
        "SELECT student_id FROM student_enrolments WHERE course_id = %s ORDER BY student_id", (course,))]
    respondents = [s for s in enrolled if s != skip][:20]
    aisha = student_id(store, REVIEW_NAME)
    if aisha not in respondents:
        respondents[-1] = aisha
    for position, student in enumerate(respondents):
        answers = [answer(rng, question, rng.random() < 0.72) for question in questions]
        if position == 0:
            answers[0]["clarification"] = "Mixed up the reward model with the policy"
        store.connection.execute(
            "INSERT INTO question_responses (id, question_set_id, student_id, answers, created_at) "
            "VALUES (%s, %s, %s, %s, %s)",
            (hex_id("response", set_id, student), set_id, student, Jsonb(answers),
             created + timedelta(hours=1 + position)),
        )
    return respondents


def week6_students(store: Store, course: str) -> None:
    """One student answers nothing in week 6, another has already answered the live checkpoint."""
    live = store.connection.execute(
        "SELECT id, questions FROM question_sets WHERE course_id = %s AND week = 6 AND status = 'published'",
        (course,),
    ).fetchone()
    store.connection.execute(
        """DELETE FROM question_responses WHERE student_id = %s AND question_set_id IN
           (SELECT id FROM question_sets WHERE course_id = %s AND week = 6)""",
        (student_id(store, NO_WEEK6_NAME), course),
    )
    answered = student_id(store, ANSWERED_LIVE_NAME)
    if not store.connection.execute(
        "SELECT 1 FROM question_responses WHERE question_set_id = %s AND student_id = %s",
        (live["id"], answered),
    ).fetchone():
        answers = [{"question_id": q["id"], "selected_indices": q["correct_indices"], "confidence": "medium",
                    "clarification": "", "is_correct": True} for q in live["questions"]]
        store.connection.execute(
            "INSERT INTO question_responses (id, question_set_id, student_id, answers, created_at) "
            "VALUES (%s, %s, %s, %s, CURRENT_TIMESTAMP - INTERVAL '2 hours')",
            (hex_id("response", live["id"], answered), live["id"], answered, Jsonb(answers)),
        )


def option(question: dict, index: int, statement=None, reasoning=None, why_wrong=None, verdict="not_checked",
           detail=None, writer=None, status="proposed", proposed=None) -> dict:
    """One option_analysis row. proposed is the AI's original wording when the instructor edited it."""
    correct = index in question["correct_indices"]
    proposed_statement, proposed_reasoning = proposed or (statement, reasoning)
    return {"question_id": question["id"], "option_index": index, "is_correct": correct,
            "statement": statement, "reasoning": reasoning, "why_wrong": None if correct else why_wrong,
            "applies_when": "left_out" if correct else "selected", "proposed_statement": proposed_statement,
            "proposed_reasoning": proposed_reasoning, "slide_verdict": verdict, "check_detail": detail,
            "writer_quote": writer, "review_status": status}


def quote(source: dict, text: str) -> dict:
    page = source["references"][0]["locator"]["page"]
    return {"quote": text, "source_id": source["id"], "location": f"{source['filename']}, p. {page}", "verified": True}


def week7_draft(store: Store, course: str, instructor: str, lectures: dict, now: datetime) -> str:
    """A draft with every kind of option the review page shows, made from sampled excerpts."""
    by_page = lectures[7]
    all_sources = sorted(by_page.values(), key=lambda s: s["references"][0]["locator"]["page"])
    # Drafting samples 20 excerpts when a week has more; the two left out are recap slides.
    sources = [s for s in all_sources if s["references"][0]["locator"]["page"] not in (39, 41)]
    week3_report = store.connection.execute(
        "SELECT generated_at, completed_at, report FROM class_insights WHERE course_id = %s AND week = 3",
        (course,),
    ).fetchone()
    week3_set = store.connection.execute(
        "SELECT sources FROM question_sets WHERE course_id = %s AND week = 3", (course,)
    ).fetchone()
    reinforcement = [s for s in week3_set["sources"] if s["id"] in ("w3s4", "w3s5")]
    page = {number: by_page[number] for number in (3, 6, 8, 10, 11, 13)}
    questions = [
        {"concept": "ReAct", "type": "mcq", "prompt": "What does the ReAct pattern add to a language model's output?",
         "options": ["Reasoning steps interleaved with tool actions", "A second model that grades every answer",
                     "Fine-tuning on the user's own conversations", "A larger context window"],
         "correct_indices": [0], "explanation": "ReAct interleaves reasoning traces and actions, reading each observation before the next step.",
         "source_ids": [page[8]["id"]]},
        {"concept": "Parts of an agent", "type": "mrq", "prompt": "Which are core parts of an LLM agent? Choose all that apply.",
         "options": ["Planning", "Memory", "Tool use", "A fixed rule table that replaces the model"],
         "correct_indices": [0, 1, 2], "explanation": "The lecture names planning, memory and tool use. A fixed rule table is not an agent.",
         "source_ids": [page[3]["id"], page[6]["id"]]},
        {"concept": "Tool calling", "type": "mcq", "prompt": "When a model calls a tool, what actually runs the tool?",
         "options": ["The model's weights", "The application code around the model", "The tokenizer", "The GPU driver"],
         "correct_indices": [1], "explanation": "The model only outputs a structured call. The application code runs the tool and returns the result.",
         "source_ids": [page[10]["id"], page[11]["id"]]},
        {"concept": "Agent memory", "type": "mcq", "prompt": "Where does an agent usually keep long-term memory?",
         "options": ["In the prompt of the current turn only", "In the model's attention mask",
                     "In an external store such as a vector database", "In the sampling temperature"],
         "correct_indices": [2], "explanation": "Long-term memory sits in an external store, such as a vector database, and is retrieved when needed.",
         "source_ids": [page[13]["id"]]},
        {"concept": "Masked self-attention", "type": "mrq",
         "prompt": "Which statements about masked self-attention in a decoder are true? Choose all that apply.",
         "options": ["It stops a position attending to later positions", "Future scores are set to negative infinity before the softmax",
                     "It is used in the encoder only", "It speeds up training by skipping tokens"],
         "correct_indices": [0, 1], "explanation": "Future positions are masked with negative infinity, so they get zero attention probability.",
         "source_ids": ["w3s4"], "generation_origin": "reinforcement", "reinforcement_weeks": [3]},
    ]
    for question in questions:
        question["id"] = hex_id("question", 7, question["concept"])
        question.setdefault("generation_origin", "current")
        question.setdefault("reinforcement_weeks", [])
    react, parts, tools, memory, masked = questions
    rows = [
        option(react, 0, writer=quote(page[8], "ReAct interleaves reasoning traces and actions"),
               verdict="supports", detail=quote(page[8], "ReAct interleaves reasoning traces and actions")),
        # Suggested by the AI and not on the slides.
        option(react, 1, "A model needs another model to check it before it can act.",
               "Students who have seen LLM-as-judge set-ups may assume ReAct is one.",
               "ReAct has one model reasoning and acting in turns. Nothing grades its answers.", verdict="not_covered"),
        # Edited by the instructor.
        option(react, 2, "Agents learn new behaviour by retraining on each conversation.",
               "Students often blur prompting patterns with fine-tuning.",
               "ReAct is a prompting pattern. It changes no weights.", status="edited",
               proposed=("Agents are fine-tuned during use.", "Fine-tuning and prompting are often mixed up.")),
        # Removed by the instructor.
        option(react, 3, "Bigger context windows are what make agents work.",
               "Long-context models are marketed for agent use.",
               "A larger window holds more text but adds no actions.", status="rejected"),
        option(parts, 0, "Planning is optional extra polish rather than a core part.",
               "Simple chat demos show no visible planning.", verdict="supports",
               detail=quote(page[3], "The core parts are planning, memory and tool use")),
        option(parts, 1, "Memory is just the chat history, so it isn't a separate part.",
               "Short-term memory looks like the transcript.", verdict="supports",
               detail=quote(page[3], "The core parts are planning, memory and tool use")),
        option(parts, 2, verdict="supports", detail=quote(page[3], "The core parts are planning, memory and tool use")),
        # The slides say this option is wrong, with the quote and page.
        option(parts, 3, "Any automated workflow counts as an agent.",
               "Rule-based automation is often sold as AI agents.",
               "Agents choose their next action from the model's output, not from hard-coded rules.",
               verdict="says_wrong", detail=quote(page[6], "A fixed rule table is not an agent")),
        option(tools, 0, "The model runs code inside its own weights.",
               "Demos show the model's answer arriving with tool results already in it.",
               "The model only writes text describing the call.", verdict="says_wrong",
               detail=quote(page[11], "The model never executes code itself")),
        option(tools, 1, writer=quote(page[10], "The application code runs the tool and returns the result to the model"),
               verdict="supports", detail=quote(page[10], "The application code runs the tool and returns the result to the model")),
        option(tools, 2, why_wrong="The tokenizer only turns text into tokens.", verdict="not_covered"),
        option(tools, 3, why_wrong="Hardware runs the model, not the tool call.", verdict="not_covered"),
        option(memory, 0, "Everything an agent remembers has to fit in the prompt.",
               "Chat interfaces show the whole conversation as context.",
               "That is short-term memory. Long-term memory sits outside the model.", verdict="implies_wrong",
               detail=quote(page[13], "Short-term memory is the context of the current conversation")),
        option(memory, 1, "Attention stores facts between sessions.",
               "Attention is described as what the model focuses on, which can sound like memory.",
               "The attention mask controls which positions are visible in one pass.", verdict="not_covered"),
        option(memory, 2, writer=quote(page[13], "Long-term memory is kept in an external store, such as a vector database"),
               verdict="supports", detail=quote(page[13], "Long-term memory is kept in an external store, such as a vector database")),
        option(memory, 3, why_wrong="Temperature changes how random sampling is.", verdict="not_covered"),
        option(masked, 0, verdict="supports", detail=quote(reinforcement[0], "We mask out attention to future words")),
        option(masked, 1, "Masking just zeroes the scores before the softmax.",
               "Zero sounds like no attention, but zero scores still get probability.", verdict="supports",
               detail=quote(reinforcement[0], "setting attention scores to negative infinity")),
        option(masked, 2, "Masking is part of every attention layer.",
               "The encoder and decoder look alike on the diagram.",
               "The encoder sees the whole input. Only the decoder's self-attention is masked."),
        option(masked, 3, "The mask exists to save compute.",
               "Masking sounds like skipping work.", "The mask stops the model peeking at future tokens. Saving time isn't its purpose."),
    ]
    set_id = hex_id("set", 7, "draft")
    reinforcement_metadata = [{
        "week": 3,
        "generated_at": (week3_report["generated_at"] or week3_report["completed_at"]).isoformat(),
        "source_ids": sorted(s["id"] for s in reinforcement),
        "card_titles": [card["title"] for card in week3_report["report"]["cards"]],
        "cards": week3_report["report"]["cards"], "original_questions": {},
    }]
    blocked = [{"prompt": "Multi-agent debate",
                "reasons": ["Marked correct, but the slide check found not_covered: Agents always agree after one round"],
                "replaced": False}]
    store.connection.execute(
        """INSERT INTO question_sets (id, course_id, week, difficulty, format, status, model, questions,
               sources, source_count, created_at, generated_questions, prompt_version, blocked_questions,
               reinforcement_sources)
           VALUES (%s, %s, 7, 'medium', 'mixed', 'draft', %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
        (set_id, course, MODEL, Jsonb(questions), Jsonb(sources + reinforcement),
         len(all_sources) + len(reinforcement), now - timedelta(hours=20),
         Jsonb({"plan": [], "questions": [], "not_tested": [{"concept": "Multi-agent debate", "reason": blocked[0]["reasons"][0]}]}),
         MODEL, Jsonb(blocked), Jsonb(reinforcement_metadata)),
    )
    for row in rows:
        reviewed = row["review_status"] != "proposed"
        store.connection.execute(
            """INSERT INTO option_analysis (question_set_id, question_id, option_index, is_correct, statement,
                   reasoning, why_wrong, applies_when, proposed_statement, proposed_reasoning, model,
                   prompt_version, writer_quote, slide_verdict, check_detail, review_status, reviewed_by,
                   reviewed_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (set_id, row["question_id"], row["option_index"], row["is_correct"], row["statement"],
             row["reasoning"], row["why_wrong"], row["applies_when"], row["proposed_statement"],
             row["proposed_reasoning"], MODEL, MODEL,
             Jsonb({k: v for k, v in row["writer_quote"].items() if k != "verified"}) if row["writer_quote"] else None,
             row["slide_verdict"], Jsonb(row["check_detail"]) if row["check_detail"] else None,
             row["review_status"], instructor if reviewed else None, now - timedelta(hours=2) if reviewed else None),
        )
    if has_column(store, "question_sets", "instructions"):
        store.connection.execute("UPDATE question_sets SET instructions = %s WHERE id = %s",
                                 ("Emphasise tool use over planning.", set_id))
    return set_id


def week4_stale(store: Store, course: str, now: datetime) -> None:
    """A week 4 report that was written, then went out of date when the data changed."""
    ids = {row["concept"]: row["id"] for row in store.connection.execute(
        """SELECT q->>'concept' AS concept, q->>'id' AS id FROM question_sets s,
                  jsonb_array_elements(s.questions) q WHERE s.course_id = %s AND s.week = 4""", (course,))}
    report = Report(
        summary="Most of the class handled prompting well, but scaling laws caused real trouble: many students "
                "seem to believe the largest affordable model always wins.",
        cards=[{
            "title": "Chinchilla scaling was read as bigger is always better",
            "question_ids": [ids["Chinchilla scaling"]],
            "wrong_options": [{"question_id": ids["Chinchilla scaling"], "option_index": 0}],
            "basis": "option_wording",
            "reason": "The wrong option echoes the general scaling message that more parameters help.",
            "reasoning": "Nine students chose the largest-model option, most of them with high confidence. The option "
                         "matches the headline idea from Kaplan et al., which may have overshadowed the data trade-off.",
            "note_ids": [], "pick_up": "Contrast Kaplan's and Hoffmann's results with a fixed compute budget.",
            "source_ids": ["w4s3"],
        }],
    )
    numbers, _ = class_insights.build_numbers(store, course, 4)
    class_insights._check_report(report, numbers)
    written = now - timedelta(days=5)
    store.connection.execute(
        """INSERT INTO class_insights (course_id, week, model, status, numbers, report, created_at,
               started_at, completed_at, generated_at, out_of_date)
           VALUES (%s, 4, %s, 'stale', %s, %s, %s, %s, %s, %s, FALSE)""",
        (course, MODEL, Jsonb(numbers), Jsonb(report.model_dump()), written, written, written, written),
    )


CONFIDENCE_WORDS = {"low": "not too sure", "medium": "fairly sure", "high": "certain"}


def review_for(question_set: dict, answers: list[dict], lectures: dict) -> dict:
    """A personal review written from a student's real week 3 answers."""
    questions = {q["id"]: q for q in question_set["questions"]}
    items, cited = [], {}
    for given in answers:
        question = questions[given["question_id"]]
        if given["is_correct"]:
            continue
        chosen = question["options"][given["selected_indices"][0]]
        source = lectures[3][question["source_ids"][0]]
        cited[source["id"]] = source
        sure = given["confidence"] != "low"
        items.append({
            "type": "misconception" if sure else "gap",
            "concept": question["concept"],
            "explanation": (f"You chose “{chosen}” and were {CONFIDENCE_WORDS[given['confidence']]} about it. "
                            if sure else f"You weren't sure here and chose “{chosen}”. ") + question["explanation"],
            "source_ids": [source["id"]],
            "source_questions": [question["id"]],
        })
    summary = (f"You got {len(answers) - len(items)} of {len(answers)} right. "
               + ("The items below are worth a second look before next week." if items
                  else "Nothing stood out this week."))
    return {"summary": summary, "reinforcement_summary": None, "insights": items,
            "sources": list(cited.values())}


def week3_reviews(store: Store, course: str, lectures: dict, now: datetime) -> list[tuple[str, str]]:
    """Personal reviews for a few week 3 students, plus one that failed."""
    question_set = store.connection.execute(
        "SELECT id, questions FROM question_sets WHERE course_id = %s AND week = 3", (course,)
    ).fetchone()
    responses = store.connection.execute(
        """SELECT r.id, r.student_id, r.answers, s.name FROM question_responses r
           JOIN students s ON s.id = r.student_id WHERE r.question_set_id = %s ORDER BY s.name""",
        (question_set["id"],),
    ).fetchall()
    aisha = student_id(store, REVIEW_NAME)
    if not any(row["student_id"] == aisha for row in responses):
        # Aisha takes over a note-free response with mistakes, so the week's totals and the saved
        # report's note order stay the same.
        quiet = [row for row in responses if not any(a["clarification"] for a in row["answers"])
                 and row["student_id"] not in (student_id(store, NO_WEEK6_NAME),)]
        taken = max(quiet, key=lambda row: sum(not a["is_correct"] for a in row["answers"]))
        store.connection.execute("UPDATE question_responses SET student_id = %s WHERE id = %s",
                                 (aisha, taken["id"]))
        taken = {**taken, "student_id": aisha, "name": REVIEW_NAME}
        responses = [taken] + [row for row in responses if row["id"] != taken["id"]]
    others = [row for row in responses if row["student_id"] != aisha]
    perfect = next((row for row in others if all(a["is_correct"] for a in row["answers"])), others[0])
    mixed = next(row for row in others if row is not perfect)
    failed = next(row for row in others if row not in (perfect, mixed))
    aisha_row = next(row for row in responses if row["student_id"] == aisha)
    written = now - timedelta(days=12)
    made = []
    for row in (aisha_row, mixed, perfect):
        store.connection.execute(
            """INSERT INTO student_insights (student_id, course_id, week, insights, status, model,
                   generated_at, updated_at) VALUES (%s, %s, 3, %s, 'completed', %s, %s, %s)""",
            (row["student_id"], course, Jsonb(review_for(question_set, row["answers"], lectures)),
             MODEL, written, written),
        )
        made.append((row["name"], "completed"))
    store.connection.execute(
        """INSERT INTO student_insights (student_id, course_id, week, insights, status, model, error,
               generated_at, updated_at) VALUES (%s, %s, 3, %s, 'failed', %s, %s, %s, %s)""",
        (failed["student_id"], course, Jsonb({"summary": "", "insights": []}), MODEL,
         "Insight generation failed (APIConnectionError).", written, written),
    )
    made.append((failed["name"], "failed"))
    store.connection.execute(
        """INSERT INTO insight_generation_jobs (id, course_id, week, status, model, created_at,
               started_at, completed_at) VALUES (%s, %s, 3, 'completed', %s, %s, %s, %s)""",
        (hex_id("job", course, 3), course, MODEL, written, written, written + timedelta(minutes=4)),
    )
    return made


def add_schedules(store: Store, course: str, draft: str, now: datetime) -> None:
    monday = (now + timedelta(days=(7 - now.weekday()) % 7 or 7)).replace(hour=1, minute=0, second=0, microsecond=0)
    schedules = [
        (7, "completed", now - timedelta(hours=20), None, draft, ""),
        (8, "scheduled", monday, None, None, "Focus on how images become tokens."),
        (9, "failed", now - timedelta(days=1), "Upload and index lecture documents for this week first.", None, ""),
    ]
    for week, status, run_at, error, set_id, instructions in schedules:
        store.connection.execute(
            """INSERT INTO quiz_schedules (id, course_id, week, count, difficulty, format, run_at, status,
                   error, question_set_id, instructions)
               VALUES (%s, %s, %s, 5, 'medium', 'mixed', %s, %s, %s, %s, %s)""",
            (hex_id("schedule", course, week), course, week, run_at, status, error, set_id, instructions),
        )


def fixed_tokens(store: Store, course: str) -> None:
    """Fixed share and enrolment tokens, so tests can open links without asking the API."""
    store.connection.execute("UPDATE courses SET enrolment_token = %s WHERE id = %s",
                             (ENROLMENT_TOKENS["IS4401"], course))
    sets = store.connection.execute(
        """SELECT id, week FROM question_sets WHERE course_id = %s AND share_token IS NOT NULL
           ORDER BY week, created_at, id""", (course,)
    ).fetchall()
    positions: dict[int, int] = {}
    for row in sets:
        positions[row["week"]] = positions.get(row["week"], 0) + 1
        store.connection.execute("UPDATE question_sets SET share_token = %s WHERE id = %s",
                                 (share_token(row["week"], positions[row["week"]]), row["id"]))


def backfill_dates(store: Store, course: str) -> None:
    """Publish and close dates, when the backend has those columns."""
    if has_column(store, "question_sets", "published_at"):
        store.connection.execute(
            # An hour after the draft was made, but never after the first answer or in the future.
            """UPDATE question_sets s SET published_at = GREATEST(s.created_at, LEAST(
                   s.created_at + INTERVAL '1 hour',
                   CURRENT_TIMESTAMP - INTERVAL '1 minute',
                   (SELECT MIN(r.created_at) - INTERVAL '1 minute' FROM question_responses r
                    WHERE r.question_set_id = s.id)))
               WHERE s.course_id = %s AND s.status IN ('published', 'closed') AND s.published_at IS NULL""",
            (course,),
        )
    if has_column(store, "question_sets", "closed_at"):
        store.connection.execute(
            """UPDATE question_sets SET closed_at = LEAST(created_at + INTERVAL '6 days', CURRENT_TIMESTAMP - INTERVAL '1 hour')
               WHERE course_id = %s AND status = 'closed' AND closed_at IS NULL""",
            (course,),
        )


def other_courses(store: Store, instructor: str, now: datetime) -> None:
    add_course(store, IS3221, instructor, now - timedelta(days=30))
    add_document(store, IS3221["id"], "Lecture 1 ERP Foundations.pdf", "lecture", 1, "extracted",
                 IS3221_PAGES, now - timedelta(days=3), 1_480_000)
    add_course(store, IS4250, instructor, now)
    store.connection.execute(
        "INSERT INTO students (id, student_id, name, email, password_hash) VALUES (%s, %s, %s, %s, %s)",
        (hex_id("student", OUTSIDER_EMAIL), OUTSIDER_MATRIC, "Eric Outsider", OUTSIDER_EMAIL,
         auth.hash_password(seed_sample.STUDENT_PASSWORD)),
    )
    for student in (hex_id("student", OUTSIDER_EMAIL), student_id(store, REVIEW_NAME)):
        store.connection.execute(
            "INSERT INTO student_enrolments (student_id, course_id) VALUES (%s, %s)", (student, IS3221["id"])
        )


def summary(store: Store, course: str) -> None:
    print("Courses (code, id, enrolment token):")
    for code, course_id in (("IS4401", course), ("IS3221", IS3221["id"]), ("IS4250", IS4250["id"])):
        print(f"  {code}  {course_id}  {ENROLMENT_TOKENS[code]}")
    print("IS4401 checkpoints (week, status, share token, set id):")
    for row in store.connection.execute(
        "SELECT week, status, share_token, id FROM question_sets WHERE course_id = %s ORDER BY week, created_at",
        (course,),
    ):
        print(f"  {row['week']}  {row['status']:<9}  {row['share_token'] or '-':<32}  {row['id']}")


def main() -> None:
    store = Store()
    try:
        guard(store)
        now = datetime.now(UTC)
        with store.connection.transaction():
            course, instructor = find_sample(store)
            remove(store, course)
            if "--remove" in sys.argv:
                print("Removed the end-to-end additions.")
                return
            lectures = add_documents(store, course, now)
            week6_closed(store, course, lectures, now)
            week6_students(store, course)
            draft = week7_draft(store, course, instructor, lectures, now)
            week4_stale(store, course, now)
            reviews = week3_reviews(store, course, lectures, now)
            add_schedules(store, course, draft, now)
            fixed_tokens(store, course)
            backfill_dates(store, course)
            other_courses(store, instructor, now)
            print("Added the end-to-end data.")
            summary(store, course)
            print("Week 3 personal reviews:", reviews)
            print(f"Outsider: {OUTSIDER_EMAIL} (IS3221 only). Nothing in week 6: {NO_WEEK6_NAME}. "
                  f"Answered live week 6: {ANSWERED_LIVE_NAME}. Student password: {seed_sample.STUDENT_PASSWORD}.")
    finally:
        store.close()


if __name__ == "__main__":
    main()
