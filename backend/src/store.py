import os

import psycopg
from psycopg.rows import dict_row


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
                self.connection.execute("""
            CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;
            CREATE EXTENSION IF NOT EXISTS pgcrypto;
            CREATE TABLE IF NOT EXISTS courses (
                id TEXT PRIMARY KEY,
                code TEXT NOT NULL,
                name TEXT NOT NULL,
                term TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                color TEXT NOT NULL DEFAULT 'green',
                enrolment_token TEXT UNIQUE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'courses'::regclass AND attname = 'enrolment_token'
                      AND NOT attisdropped) THEN
                    ALTER TABLE courses ADD COLUMN enrolment_token TEXT;
                END IF;
            END $$;
            UPDATE courses
            SET enrolment_token = REPLACE(gen_random_uuid()::text, '-', '')
            WHERE enrolment_token IS NULL;

            CREATE TABLE IF NOT EXISTS students (
                id TEXT PRIMARY KEY,
                student_id TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE UNIQUE INDEX IF NOT EXISTS students_email_lower_idx
                ON students(LOWER(email));

            CREATE TABLE IF NOT EXISTS student_enrolments (
                student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
                course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
                enrolled_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (student_id, course_id)
            );
            CREATE INDEX IF NOT EXISTS student_enrolments_course_idx
                ON student_enrolments(course_id);

            CREATE TABLE IF NOT EXISTS student_sessions (
                id TEXT PRIMARY KEY,
                student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TIMESTAMPTZ NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS student_sessions_student_idx
                ON student_sessions(student_id);
            CREATE INDEX IF NOT EXISTS student_sessions_expiry_idx
                ON student_sessions(expires_at);

            CREATE TABLE IF NOT EXISTS instructors (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE UNIQUE INDEX IF NOT EXISTS instructors_email_lower_idx
                ON instructors(LOWER(email));

            CREATE TABLE IF NOT EXISTS instructor_sessions (
                id TEXT PRIMARY KEY,
                instructor_id TEXT NOT NULL REFERENCES instructors(id) ON DELETE CASCADE,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TIMESTAMPTZ NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS instructor_sessions_instructor_idx
                ON instructor_sessions(instructor_id);
            CREATE INDEX IF NOT EXISTS instructor_sessions_expiry_idx
                ON instructor_sessions(expires_at);

            CREATE TABLE IF NOT EXISTS course_instructors (
                course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
                instructor_id TEXT NOT NULL REFERENCES instructors(id) ON DELETE CASCADE,
                added_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (course_id, instructor_id)
            );
            CREATE INDEX IF NOT EXISTS course_instructors_instructor_idx
                ON course_instructors(instructor_id);
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'courses'::regclass AND conname = 'courses_code_term_key') THEN
                    ALTER TABLE courses DROP CONSTRAINT courses_code_term_key;
                END IF;
            END $$;

            -- Courses with no instructor (made before instructor accounts existed, or on an
            -- older branch) go to a default development instructor. Its login is
            -- instructor@synapse.local with the password "synapse" (see README).
            INSERT INTO instructors (id, name, email, password_hash)
            SELECT REPLACE(gen_random_uuid()::text, '-', ''), 'Default instructor',
                   'instructor@synapse.local',
                   'scrypt$16384$8$1$BXqJQbjsjfAiTmc_4-MamQ$iAibiT0MEkdfPhqGi4-rpOyA8TCK6LZ6U1Z0Kblpo1zrseocxfxYf2xyYSm20PMJg-VrWpITjkbKIYoz9k4tdg'
            WHERE EXISTS (
                SELECT 1 FROM courses c
                WHERE NOT EXISTS (SELECT 1 FROM course_instructors ci WHERE ci.course_id = c.id)
            )
            ON CONFLICT DO NOTHING;
            INSERT INTO course_instructors (course_id, instructor_id)
            SELECT c.id, i.id
            FROM courses c
            JOIN instructors i ON LOWER(i.email) = 'instructor@synapse.local'
            WHERE NOT EXISTS (SELECT 1 FROM course_instructors ci WHERE ci.course_id = c.id);

            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                course TEXT NOT NULL,
                source_key TEXT NOT NULL,
                active_run_id TEXT,
                UNIQUE(course, source_key)
            );
            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL REFERENCES documents(id),
                revision INTEGER NOT NULL,
                fingerprint TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL,
                metadata JSONB NOT NULL,
                options JSONB NOT NULL,
                sha256 TEXT NOT NULL,
                filename TEXT NOT NULL,
                error TEXT,
                extraction JSONB,
                original BYTEA,
                UNIQUE(document_id, revision)
            );
            CREATE TABLE IF NOT EXISTS chunks (
                id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
                ordinal INTEGER NOT NULL,
                text TEXT NOT NULL,
                sources JSONB NOT NULL,
                embedding_model TEXT NOT NULL,
                embedding public.vector(1536) NOT NULL,
                UNIQUE(run_id, ordinal)
            );
            CREATE TABLE IF NOT EXISTS question_sets (
                id TEXT PRIMARY KEY,
                course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
                week INTEGER NOT NULL,
                difficulty TEXT NOT NULL,
                format TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'draft',
                model TEXT NOT NULL,
                questions JSONB NOT NULL,
                sources JSONB NOT NULL,
                source_count INTEGER NOT NULL,
                share_token TEXT UNIQUE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS question_sets_course_idx ON question_sets(course_id);
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'question_sets'::regclass AND attname = 'generated_questions'
                      AND NOT attisdropped) THEN
                    ALTER TABLE question_sets ADD COLUMN generated_questions JSONB;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'question_sets'::regclass AND attname = 'prompt_version'
                      AND NOT attisdropped) THEN
                    ALTER TABLE question_sets ADD COLUMN prompt_version TEXT;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'question_sets'::regclass AND attname = 'blocked_questions'
                      AND NOT attisdropped) THEN
                    ALTER TABLE question_sets
                        ADD COLUMN blocked_questions JSONB NOT NULL DEFAULT '[]';
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'question_sets'::regclass AND attname = 'reinforcement_sources'
                      AND NOT attisdropped) THEN
                    ALTER TABLE question_sets
                        ADD COLUMN reinforcement_sources JSONB NOT NULL DEFAULT '[]';
                END IF;
                -- Sets published before these columns existed keep NULL, so no date is made up.
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'question_sets'::regclass AND attname = 'published_at'
                      AND NOT attisdropped) THEN
                    ALTER TABLE question_sets ADD COLUMN published_at TIMESTAMPTZ;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'question_sets'::regclass AND attname = 'closed_at'
                      AND NOT attisdropped) THEN
                    ALTER TABLE question_sets ADD COLUMN closed_at TIMESTAMPTZ;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'question_sets'::regclass AND attname = 'instructions'
                      AND NOT attisdropped) THEN
                    ALTER TABLE question_sets ADD COLUMN instructions TEXT NOT NULL DEFAULT '';
                END IF;
            END $$;
            -- One row per option. Kept apart from question_sets.questions because students must
            -- never receive it.
            CREATE TABLE IF NOT EXISTS option_analysis (
                question_set_id TEXT NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
                question_id TEXT NOT NULL,
                option_index INTEGER NOT NULL,
                is_correct BOOLEAN NOT NULL,
                -- the current wording; NULL means "no clear misconception"
                statement TEXT,
                reasoning TEXT,
                why_wrong TEXT,              -- wrong options only; instructors only
                applies_when TEXT NOT NULL,  -- selected (wrong option), left_out (missed correct)
                -- what the AI proposed after the fit check, never changed
                proposed_statement TEXT,
                proposed_reasoning TEXT,
                model TEXT,
                prompt_version TEXT,
                writer_quote JSONB,          -- quote, source id, slide location; verified only
                slide_verdict TEXT NOT NULL DEFAULT 'not_checked',
                    -- says_wrong, implies_wrong, not_covered, supports,
                    -- not_checked (sample rows and edited questions)
                check_detail JSONB,          -- quote, source id, slide location, verified
                -- the instructor's decisions
                review_status TEXT NOT NULL DEFAULT 'proposed',
                    -- proposed, edited, rejected
                reviewed_by TEXT REFERENCES instructors(id) ON DELETE SET NULL,
                reviewed_at TIMESTAMPTZ,
                PRIMARY KEY (question_set_id, question_id, option_index)
            );
            CREATE TABLE IF NOT EXISTS question_responses (
                id TEXT PRIMARY KEY,
                question_set_id TEXT NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
                student_id TEXT REFERENCES students(id) ON DELETE CASCADE,
                answers JSONB NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'question_responses'::regclass AND attname = 'student_id'
                      AND NOT attisdropped) THEN
                    ALTER TABLE question_responses ADD COLUMN student_id TEXT;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'question_responses'::regclass
                      AND conname = 'question_responses_student_id_fkey') THEN
                    ALTER TABLE question_responses
                        ADD CONSTRAINT question_responses_student_id_fkey
                        FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE;
                END IF;
            END $$;
            CREATE INDEX IF NOT EXISTS question_responses_student_idx
                ON question_responses(student_id);
            CREATE INDEX IF NOT EXISTS question_responses_set_idx
                ON question_responses(question_set_id);
            CREATE UNIQUE INDEX IF NOT EXISTS question_responses_student_set_unique
                ON question_responses(student_id, question_set_id)
                WHERE student_id IS NOT NULL;
            CREATE TABLE IF NOT EXISTS insight_generation_jobs (
                id TEXT PRIMARY KEY,
                course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
                week INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'queued',
                model TEXT NOT NULL,
                error TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                started_at TIMESTAMPTZ,
                completed_at TIMESTAMPTZ
            );
            CREATE UNIQUE INDEX IF NOT EXISTS insight_generation_active_idx
                ON insight_generation_jobs(course_id, week)
                WHERE status IN ('queued', 'running');
            CREATE INDEX IF NOT EXISTS insight_generation_jobs_course_idx
                ON insight_generation_jobs(course_id, week, created_at DESC);

            CREATE TABLE IF NOT EXISTS student_insights (
                student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
                course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
                week INTEGER NOT NULL,
                insights JSONB NOT NULL,
                status TEXT NOT NULL DEFAULT 'completed',
                model TEXT NOT NULL,
                error TEXT,
                generated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (student_id, course_id, week)
            );
            CREATE INDEX IF NOT EXISTS student_insights_course_idx
                ON student_insights(course_id, week, status);
            CREATE TABLE IF NOT EXISTS class_insights (
                course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
                week INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'queued',
                model TEXT NOT NULL,
                numbers JSONB,
                draft JSONB,
                review JSONB,
                report JSONB,
                error TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                started_at TIMESTAMPTZ,
                completed_at TIMESTAMPTZ,
                PRIMARY KEY (course_id, week)
            );
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'class_insights'::regclass AND attname = 'generated_at'
                      AND NOT attisdropped) THEN
                    ALTER TABLE class_insights ADD COLUMN generated_at TIMESTAMPTZ;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'class_insights'::regclass AND attname = 'out_of_date'
                      AND NOT attisdropped) THEN
                    ALTER TABLE class_insights
                        ADD COLUMN out_of_date BOOLEAN NOT NULL DEFAULT FALSE;
                END IF;
            END $$;
            CREATE TABLE IF NOT EXISTS quiz_schedules (
                id TEXT PRIMARY KEY,
                course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
                week INTEGER NOT NULL,
                count INTEGER NOT NULL,
                difficulty TEXT NOT NULL,
                format TEXT NOT NULL,
                run_at TIMESTAMPTZ NOT NULL,
                status TEXT NOT NULL DEFAULT 'scheduled',
                error TEXT,
                question_set_id TEXT REFERENCES question_sets(id) ON DELETE SET NULL
            );
            CREATE INDEX IF NOT EXISTS quiz_schedules_course_idx ON quiz_schedules(course_id);
            CREATE INDEX IF NOT EXISTS quiz_schedules_due_idx ON quiz_schedules(run_at)
                WHERE status IN ('scheduled', 'running');
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'quiz_schedules'::regclass AND attname = 'instructions'
                      AND NOT attisdropped) THEN
                    ALTER TABLE quiz_schedules ADD COLUMN instructions TEXT NOT NULL DEFAULT '';
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'quiz_schedules'::regclass AND attname = 'reinforcement_weeks'
                      AND NOT attisdropped) THEN
                    ALTER TABLE quiz_schedules
                        ADD COLUMN reinforcement_weeks JSONB NOT NULL DEFAULT '[]';
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'quiz_schedules'::regclass AND attname = 'reinforcement_count'
                      AND NOT attisdropped) THEN
                    ALTER TABLE quiz_schedules
                        ADD COLUMN reinforcement_count INTEGER NOT NULL DEFAULT 0;
                END IF;
                IF NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = 'quiz_schedules'::regclass
                      AND attname = 'reinforcement_insight_count'
                      AND NOT attisdropped) THEN
                    ALTER TABLE quiz_schedules
                        ADD COLUMN reinforcement_insight_count INTEGER NOT NULL DEFAULT 0;
                END IF;
            END $$;
        """)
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
        if row["original"] is None:
            raise ValueError("This older run has no database original. Re-ingest the source file.")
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
