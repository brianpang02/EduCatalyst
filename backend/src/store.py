import os

import psycopg
from psycopg.rows import dict_row

SCHEMA_SQL = r"""
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    term TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT 'green',
    enrolment_token TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS students_email_lower_idx ON students (lower(email));

CREATE TABLE IF NOT EXISTS instructors (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS instructors_email_lower_idx ON instructors (lower(email));

CREATE TABLE IF NOT EXISTS course_instructors (
    course_id TEXT NOT NULL REFERENCES courses ON DELETE CASCADE,
    instructor_id TEXT NOT NULL REFERENCES instructors ON DELETE CASCADE,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (course_id, instructor_id)
);
CREATE INDEX IF NOT EXISTS course_instructors_instructor_idx ON course_instructors (instructor_id);

CREATE TABLE IF NOT EXISTS student_enrolments (
    student_id TEXT NOT NULL REFERENCES students ON DELETE CASCADE,
    course_id TEXT NOT NULL REFERENCES courses ON DELETE CASCADE,
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, course_id)
);
CREATE INDEX IF NOT EXISTS student_enrolments_course_idx ON student_enrolments (course_id);

CREATE TABLE IF NOT EXISTS student_sessions (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS student_sessions_student_idx ON student_sessions (student_id);
CREATE INDEX IF NOT EXISTS student_sessions_expiry_idx ON student_sessions (expires_at);

CREATE TABLE IF NOT EXISTS instructor_sessions (
    id TEXT PRIMARY KEY,
    instructor_id TEXT NOT NULL REFERENCES instructors ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS instructor_sessions_instructor_idx
    ON instructor_sessions (instructor_id);
CREATE INDEX IF NOT EXISTS instructor_sessions_expiry_idx ON instructor_sessions (expires_at);

-- The ingestion pipeline stores revisions and citations against a course document.
CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    course TEXT NOT NULL REFERENCES courses ON DELETE CASCADE,
    source_key TEXT NOT NULL,
    active_run_id TEXT,
    UNIQUE (course, source_key),
    UNIQUE (course, id)
);
CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK (revision > 0),
    fingerprint TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    metadata JSONB NOT NULL,
    options JSONB NOT NULL,
    sha256 TEXT NOT NULL,
    filename TEXT NOT NULL,
    error TEXT,
    extraction JSONB,
    original BYTEA NOT NULL,
    UNIQUE (document_id, revision)
);
CREATE TABLE IF NOT EXISTS chunks (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    text TEXT NOT NULL,
    sources JSONB NOT NULL,
    embedding_model TEXT NOT NULL,
    embedding public.vector(1536) NOT NULL,
    UNIQUE (run_id, ordinal)
);

CREATE TABLE IF NOT EXISTS lectures (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses ON DELETE CASCADE,
    week INTEGER NOT NULL CHECK (week > 0),
    title TEXT NOT NULL CHECK (title ~ '\S'),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
    share_token TEXT NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (course_id, id)
);
CREATE INDEX IF NOT EXISTS lectures_course_week_idx ON lectures (course_id, week);

-- A slide deck can support several lectures. Both ends must belong to the same course.
CREATE TABLE IF NOT EXISTS lecture_materials (
    course_id TEXT NOT NULL,
    lecture_id TEXT NOT NULL,
    document_id TEXT NOT NULL,
    PRIMARY KEY (lecture_id, document_id),
    FOREIGN KEY (course_id, lecture_id) REFERENCES lectures (course_id, id) ON DELETE CASCADE,
    FOREIGN KEY (course_id, document_id) REFERENCES documents (course, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS lecture_exercises (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    lecture_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position > 0),
    UNIQUE (lecture_id, position),
    UNIQUE (course_id, id),
    FOREIGN KEY (course_id, lecture_id) REFERENCES lectures (course_id, id) ON DELETE CASCADE
);

-- Add a revision when editing a released exercise, so a submission retains its original prompt,
-- rubric and, for Explore and Discover, the visualisation and controls the student used.
CREATE TABLE IF NOT EXISTS exercise_versions (
    exercise_id TEXT NOT NULL REFERENCES lecture_exercises ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version > 0),
    exercise_type TEXT NOT NULL
        CHECK (exercise_type IN ('apply_and_defend', 'explore_and_discover')),
    learning_objective TEXT NOT NULL CHECK (learning_objective ~ '\S'),
    prompt TEXT NOT NULL CHECK (prompt ~ '\S'),
    counterargument_prompt TEXT,
    -- Renderer identifier, adjustable controls and any renderer-specific parameters.
    visualisation_spec JSONB,
    rubric JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(rubric) = 'array'),
    source_references JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(source_references) = 'array'),
    is_published BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (exercise_id, version),
    UNIQUE (exercise_id, version, exercise_type),
    CHECK (
        (exercise_type = 'apply_and_defend' AND visualisation_spec IS NULL)
        OR (exercise_type = 'explore_and_discover' AND counterargument_prompt IS NULL
            AND visualisation_spec IS NOT NULL AND jsonb_typeof(visualisation_spec) = 'object'
            AND visualisation_spec ?& ARRAY['renderer', 'controls']
            AND jsonb_typeof(visualisation_spec->'renderer') = 'string'
            AND (visualisation_spec->>'renderer') ~ '\S'
            AND jsonb_typeof(visualisation_spec->'controls') = 'array'
            AND visualisation_spec->'controls' <> '[]')
    )
);
CREATE UNIQUE INDEX IF NOT EXISTS exercise_versions_published_idx
    ON exercise_versions (exercise_id) WHERE is_published;

CREATE TABLE IF NOT EXISTS exercise_submissions (
    exercise_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    exercise_type TEXT NOT NULL,
    course_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    recommendation TEXT,
    justification TEXT,
    counterargument_response TEXT,
    -- Ordered snapshots of control values and their results.
    exploration_steps JSONB,
    discovery TEXT,
    assessment JSONB CHECK (jsonb_typeof(assessment) = 'object'),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (exercise_id, student_id),
    FOREIGN KEY (exercise_id, version, exercise_type)
        REFERENCES exercise_versions (exercise_id, version, exercise_type) ON DELETE CASCADE,
    FOREIGN KEY (course_id, exercise_id)
        REFERENCES lecture_exercises (course_id, id) ON DELETE CASCADE,
    FOREIGN KEY (student_id, course_id) REFERENCES student_enrolments ON DELETE CASCADE,
    CHECK (
        (exercise_type = 'apply_and_defend'
            AND recommendation IS NOT NULL AND recommendation ~ '\S'
            AND justification IS NOT NULL AND justification ~ '\S'
            AND exploration_steps IS NULL AND discovery IS NULL)
        OR (exercise_type = 'explore_and_discover'
            AND exploration_steps IS NOT NULL AND jsonb_typeof(exploration_steps) = 'array'
            AND exploration_steps <> '[]' AND discovery IS NOT NULL AND discovery ~ '\S'
            AND recommendation IS NULL AND justification IS NULL
            AND counterargument_response IS NULL)
    )
);

CREATE TABLE IF NOT EXISTS lecture_reflections (
    lecture_id TEXT NOT NULL,
    course_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    learned_text TEXT NOT NULL CHECK (learned_text ~ '\S'),
    learned_word_count INTEGER GENERATED ALWAYS AS (regexp_count(learned_text, '\S+')) STORED,
    -- Evaluates learned_text only. An absent assessment means it has not yet been reviewed.
    quality_assessment JSONB CHECK (jsonb_typeof(quality_assessment) = 'object'),
    unclear_points TEXT NOT NULL DEFAULT '',
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (lecture_id, student_id),
    FOREIGN KEY (course_id, lecture_id) REFERENCES lectures (course_id, id) ON DELETE CASCADE,
    FOREIGN KEY (student_id, course_id) REFERENCES student_enrolments ON DELETE CASCADE
);

-- Each finding can cite classroom evidence and retain its original wording after curation.
CREATE TABLE IF NOT EXISTS instructor_insights (
    id TEXT PRIMARY KEY,
    lecture_id TEXT NOT NULL,
    course_id TEXT NOT NULL,
    suggested_text TEXT NOT NULL CHECK (suggested_text ~ '\S'),
    evidence JSONB NOT NULL CHECK (jsonb_typeof(evidence) = 'array' AND evidence <> '[]'),
    review_status TEXT NOT NULL DEFAULT 'suggested'
        CHECK (review_status IN ('suggested', 'selected', 'dismissed')),
    curated_text TEXT,
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (course_id, lecture_id) REFERENCES lectures (course_id, id) ON DELETE CASCADE,
    FOREIGN KEY (course_id, reviewed_by) REFERENCES course_instructors (course_id, instructor_id)
        ON DELETE SET NULL (reviewed_by),
    CHECK (
        (review_status = 'suggested' AND reviewed_at IS NULL AND reviewed_by IS NULL
            AND curated_text IS NULL)
        OR (review_status IN ('selected', 'dismissed') AND reviewed_at IS NOT NULL)
    )
);
CREATE INDEX IF NOT EXISTS instructor_insights_lecture_idx
    ON instructor_insights (lecture_id, review_status);
"""


class Store:
    run_columns = (
        "r.id, r.document_id, r.revision, r.fingerprint, r.status, r.created_at, "
        "r.metadata, r.options, r.sha256, r.filename, r.error"
    )

    def __init__(self, database_url: str | None = None):
        database_url = database_url or os.environ.get("DATABASE_URL")
        if not database_url:
            raise ValueError("Set DATABASE_URL to the PostgreSQL connection URL. See README.md.")
        self.connection = psycopg.connect(
            database_url,
            autocommit=True,
            row_factory=dict_row,
            connect_timeout=5,
        )
        try:
            with self.connection.transaction():
                self.connection.execute("SELECT pg_advisory_xact_lock(5743201901)")
                self.connection.execute(SCHEMA_SQL)
        except Exception:
            self.connection.close()
            raise

    def close(self):
        self.connection.close()

    def get_original(self, run_id: str) -> bytes:
        row = self.connection.execute(
            "SELECT original FROM runs WHERE id = %s",
            (run_id,),
        ).fetchone()
        if row is None:
            raise ValueError(f"Unknown run: {run_id}")
        return bytes(row["original"])

    def get_run(self, run_id: str) -> dict:
        row = self.connection.execute(
            f"SELECT {self.run_columns} FROM runs r WHERE r.id = %s",
            (run_id,),
        ).fetchone()
        if row is None:
            raise ValueError(f"Unknown run: {run_id}")
        return self.decode(row)

    def get_extraction(self, run_id: str) -> dict:
        row = self.connection.execute(
            "SELECT extraction FROM runs WHERE id = %s",
            (run_id,),
        ).fetchone()
        if row is None or row["extraction"] is None:
            raise ValueError(f"No completed extraction for run: {run_id}")
        return row["extraction"]

    @staticmethod
    def decode(row) -> dict:
        result = dict(row)
        result["created_at"] = result["created_at"].isoformat()
        return result

    def list_runs(self, course: str | None = None) -> list[dict]:
        query = f"""SELECT {self.run_columns}, COALESCE(d.active_run_id = r.id, FALSE) AS active
                   FROM runs r JOIN documents d ON d.id = r.document_id"""
        parameters = ()
        if course:
            query += " WHERE d.course = %s"
            parameters = (course,)
        query += " ORDER BY r.created_at DESC, r.revision DESC"
        return [self.decode(row) for row in self.connection.execute(query, parameters)]
