# EduCatalyst

EduCatalyst turns each week's lecture into a short checkpoint. Instructors upload teaching
materials, review AI-drafted MCQ/MRQ questions, publish them, and share a link or QR code.
Students answer on their phones with a confidence level and optional notes. Instructors then
see the results and can create a class report, and students can get a personal review of
their answers.

The application uses a Next.js frontend, a FastAPI backend, and PostgreSQL with pgvector.
The ingestion layer extracts text, preserves source references, and stores versioned documents
and semantic chunk embeddings for retrieval-augmented insights. Drafts can also reinforce
earlier class insights. Extraction, embeddings, question generation and insights use OpenAI.

The completed application includes instructor and student accounts, course enrolment,
versioned material ingestion, reviewed and scheduled checkpoints, live results, class
reports, reinforcement questions, and personalised student reviews with lecture citations.
Rich text and mathematical notation are rendered with Markdown and KaTeX.

**Evaluators: start with the [local quick start](#local-evaluator-quick-start).**
The application runs on one computer with Docker Desktop and two terminals. A hosted
server, domain name, HTTPS certificate, Nginx and systemd are not needed for local testing.

- [Local evaluator quick start](#local-evaluator-quick-start)
- [Detailed local setup](#local-setup)
- [Using the application](#using-the-application)
- [Question drafting workflow](#how-drafts-are-written)
- [Student insights and RAG](#student-insights)
- [Development and evaluation](#development)
- [Optional server deployment — hosted production only](#server-deployment)

The supplied Compose file runs PostgreSQL and optional pgAdmin only. The Python backend
and Next.js server run separately; there is no application Docker image or hosted deployment
configuration in this repository.

## Requirements

- Python 3.11+ and [uv](https://docs.astral.sh/uv/).
- Node.js **24** and npm. This version also satisfies the included Vitest dependency;
  Node 25 does not satisfy its declared engine requirement.
- PostgreSQL with pgvector, or Docker Desktop to run the included development database.
- For live AI features: an OpenAI API key with access to the configured extraction,
  question, checker and insight models, plus `text-embedding-3-small`. The supplied
  sample data can be explored without a key.

Install [uv](https://docs.astral.sh/uv/getting-started/installation/),
[Node.js](https://nodejs.org/en/download), and either
[Docker Desktop](https://docs.docker.com/desktop/) for local use or
[Docker Engine with Compose](https://docs.docker.com/engine/install/) for a server.

## Quick start

Install the requirements above, open Docker Desktop, then open a terminal in the
cloned repository. This runs the frontend, backend and database locally. Live AI
features still require an internet connection to OpenAI.

### 1. First-time setup

Run from the repository root:

```sh
uv sync --group dev --no-install-project
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
npm --prefix apps/web ci
docker compose up -d db
docker compose ps db
```

Wait until the database status shows **healthy**. Keep the default local
`DATABASE_URL` in `.env` and `API_BASE_URL=http://127.0.0.1:8002` in
`apps/web/.env.local`. Leave `ENVIRONMENT` unset for local HTTP.
On subsequent runs, keep your existing environment files instead of copying over them.

For full feature testing, put your OpenAI key in the root `.env` and check that its
model settings are available to your account. For a sample-data walkthrough, set
`OPENAI_API_KEY=` to an empty value; the seed and saved results need no API calls.

### 2. Load the sample course

From the repository root:

```sh
uv run --no-sync --env-file .env python -m backend.seed_sample
```

This adds the sample IS4401 course, students, checkpoints, responses and saved class
reports. Running it again resets that sample data. It does not upload lecture files.

### 3. Start the two servers

**Terminal 1 — backend**, from the repository root:

```sh
uv run --no-sync uvicorn backend.src.api.app:app --reload --env-file .env --host 127.0.0.1 --port 8002
```

**Terminal 2 — frontend**, from the repository root:

```sh
npm --prefix apps/web run dev
```

Keep both terminals and Docker Desktop running. Open
[http://127.0.0.1:3000](http://127.0.0.1:3000).
The backend health check at [http://127.0.0.1:8002/api/health](http://127.0.0.1:8002/api/health)
should return `{"status":"ok"}`.

### 4. Try the application

| Portal | Sample login | Password |
|---|---|---|
| [Instructor](http://127.0.0.1:3000/instructor/login) | `instructor@educatalyst.local` | `educatalyst` |
| [Student](http://127.0.0.1:3000/login) | `aisha.rahman@demo.educatalyst.local` | `password123` |

**Without an OpenAI key:** open the sample course, inspect closed checkpoints and
results in Weeks 1–5, and read the saved class reports in Weeks 1–3. Sign in as a
sample student and answer the live Week 6 checkpoint. These actions use the local database.

**With an OpenAI key:** create a new course, upload a short lecture with a teaching
week, and wait for **Ready**. Draft, review and publish questions. Enrol a student
using the course link, submit answers with confidence and clarification notes, then
close the week and create class and personal reports. This exercises extraction,
embeddings, the drafting agents and RAG; these AI operations incur API charges.
To test scheduling, schedule a draft a few minutes ahead for an indexed lecture week
and keep the backend running.

Use the browser's student link to test on the same computer. For an actual phone QR
scan, follow [Sharing with a phone during local development](#sharing-with-a-phone-during-local-development).

### 5. Stop and resume

Press **Ctrl+C** in each server terminal. From the repository root, stop the database:

```sh
docker compose stop db
```

To resume, run `docker compose up -d db` and the two server commands from step 3.
Your data is retained. Do not use `docker compose down -v` unless you intend to delete
the database. Dependency installation, environment-file copying and sample seeding
are not required every time.

## Local setup

This section provides additional setup details and optional pgAdmin access. Evaluators
who completed the quick start can go directly to [Using the application](#using-the-application).

### 1. Install backend dependencies

From the repository root:

```sh
uv sync --group dev --no-install-project
cp .env.example .env
```

On a new machine, clone the repository first and change into its directory. Copy the
environment examples only on initial setup; preserve existing credentials when updating.

The backend runs directly from the repository. `--no-install-project` installs its
dependencies without building a Python package; the commands below use `--no-sync`
to reuse that environment.

### 2. Start PostgreSQL and pgAdmin

With Docker Desktop running:

```sh
docker compose up -d
```

If you do not need pgAdmin, use `docker compose up -d db`. The default pgAdmin port
mapping listens on all host interfaces; keep it off untrusted networks.

The included database listens on `127.0.0.1:5434` and persists data in the
`educatalyst_postgres_data` Docker volume. The root `.env` contains its connection URL:

```dotenv
DATABASE_URL=postgresql://educatalyst:educatalyst@127.0.0.1:5434/educatalyst
```

The development database, login role, and password are all `educatalyst`. These
credentials are for local development. Docker Compose uses the project name
`educatalyst` to keep its containers and volume separate from other local projects.
If you are moving from an earlier project name, Compose creates a fresh volume on
first start. To keep using your existing database, start it with its original
Compose settings and point `DATABASE_URL` at it with its existing credentials.
An existing sample course keeps its original logins. Use a fresh database for
the EduCatalyst sample seed. Submit any unfinished checkpoints in the previous
app before switching, since each app keeps its own browser drafts and sessions.

The database image is `pgvector/pgvector:pg17-trixie`. When upgrading an existing
`postgres:17` setup, back up the database, then run `docker compose up -d db`.
Compose replaces the container while retaining the same PostgreSQL 17 data volume;
do not remove the volume.

For another PostgreSQL instance, install pgvector and update `DATABASE_URL`.
Backend startup enables the `vector` extension in `public` and creates missing
tables. If the application role cannot create extensions, an administrator must
first run `CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;` and
`CREATE EXTENSION IF NOT EXISTS pgcrypto;` in the application database.
The application role needs permission to create and alter its tables and read/write data.
Set `POSTGRES_PORT` before starting Docker Compose to use another host port,
and update the URL accordingly.

### 3. Set up pgAdmin

Open [pgAdmin](http://127.0.0.1:5051) and sign in with:

- Email: `admin@example.com`
- Password: `admin`

Right-click **Servers**, select **Register > Server**, and enter `EduCatalyst` as the
name under **General**. Under **Connection**, use:

| Field | Value |
|---|---|
| Host name/address | `db` |
| Port | `5432` |
| Maintenance database | `educatalyst` |
| Username | `educatalyst` |
| Password | `educatalyst` |

Select **Save**. pgAdmin connects through Docker using `db:5432`; applications
running on your computer connect through `127.0.0.1:5434`.

After the backend first starts, expand **EduCatalyst > Databases > educatalyst > Schemas >
public > Tables** to see `courses`, `students`, `student_enrolments`,
`student_sessions`, `documents`, `runs`, and `chunks`.
They all use the same database connection registered above.

### 4. Configure OpenAI

Add these settings to the root `.env`:

```dotenv
OPENAI_API_KEY=your-api-key
OPENAI_VISION_MODEL=gpt-6.1-terra
OPENAI_QUESTION_MODEL=gpt-6.1-sol
OPENAI_INSIGHT_MODEL=gpt-6.1-terra
# Optional: a different model for checking drafts. Falls back to OPENAI_QUESTION_MODEL.
OPENAI_CHECKER_MODEL=
```

Keep the key in the backend environment only. After changing `.env`, stop the
backend with Ctrl+C and run its startup command again; `--reload` does not reload
environment settings. Re-upload affected documents to generate a new extraction;
existing extractions are saved results. The same key is used for extraction and
embeddings; there is no separate vector database connection or embedding service to run.
Question generation also uses this key. `OPENAI_QUESTION_MODEL` must support the
Responses API and structured outputs. It is required for drafting; it does not fall
back to the extraction model. `OPENAI_INSIGHT_MODEL` is required for reports.

| Setting | Location | Purpose |
|---|---|---|
| `DATABASE_URL` | Root `.env` | PostgreSQL connection for all application data and vectors. |
| `OPENAI_API_KEY` | Root `.env` | Backend-only API credential. |
| `OPENAI_VISION_MODEL` | Root `.env` | Extraction model; must support images and `reasoning.effort=none`. |
| `OPENAI_QUESTION_MODEL` | Root `.env` | Planner and question/misconception writers. |
| `OPENAI_CHECKER_MODEL` | Root `.env`, optional | Checkers; defaults to `OPENAI_QUESTION_MODEL`. |
| `OPENAI_INSIGHT_MODEL` | Root `.env` | Class reports and personal reviews. |
| `ENVIRONMENT` | Backend environment | Set to `production` for HTTPS-only session cookies. Leave unset for local HTTP. |
| `API_BASE_URL` | `apps/web/.env.local` | Backend address reachable from the Next.js server, including scheme and port. |

The model names in `.env.example` are the project's configured choices; use models
available to your account that meet these requirements. No `NEXT_PUBLIC_` API key is needed.

### 5. Start the application

Keep both servers running: the frontend uses FastAPI for course management and
document ingestion. From the repository root, start the backend in one terminal:

```sh
uv run --no-sync uvicorn backend.src.api.app:app --reload --env-file .env --port 8002
```

This loads `DATABASE_URL` from `.env` and starts the backend on `127.0.0.1:8002`.

In a second terminal, start the frontend from the repository root:

```sh
cd apps/web
npm ci
cp .env.example .env.local
npm run dev
```

The frontend's `.env.local` contains:

```dotenv
API_BASE_URL=http://127.0.0.1:8002
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) and choose the instructor
workspace (`/instructor`) or the student portal (`/student`). The frontend forwards API
requests to the backend using `API_BASE_URL`. Restart the frontend after changing
this setting.

Confirm backend/database connectivity at
[http://127.0.0.1:8002/api/health](http://127.0.0.1:8002/api/health), which returns
`{"status":"ok"}`. Backend API documentation is at
[http://127.0.0.1:8002/docs](http://127.0.0.1:8002/docs).

### 6. Stop or restart the backend

Press **Ctrl+C** in the terminal running the backend to stop it. To start it again,
run this from the repository root and keep the terminal open:

```sh
uv run --no-sync uvicorn backend.src.api.app:app --reload --env-file .env --port 8002
```

Python code changes reload automatically. Changes to `.env` require a full stop
and restart. Run `uv sync --group dev --no-install-project` again only when backend
dependencies change.

If the backend is running in the background and you have no terminal attached,
find its process ID:

```sh
ps -axo pid,command | grep '[u]vicorn.*8002'
```

Choose the PID on the Python/Uvicorn line, rather than the `uv run` wrapper line.
Replace `PID` below with that number to stop the backend, then run the startup
command above in your own terminal:

```sh
kill -TERM PID
```

Process IDs change each time the backend starts; look up the current one each time.

Stop the frontend with **Ctrl+C** in its terminal. Stop the local database and pgAdmin
with `docker compose stop`; start them again with `docker compose up -d`.
`docker compose down` retains the database volume, but `docker compose down -v` deletes it.

## Using the application

Instructors register at `/instructor/register` and log in at `/instructor/login` with
their email address. Each instructor sees and manages only the courses they created.
Different instructors can use the same course code and term for separate courses.
The same instructor cannot create a duplicate code and term.
Courses with no instructor, such as courses created before instructor accounts existed,
are given to a default development instructor: log in as `instructor@educatalyst.local`
with the password `educatalyst` to reach them.

The home page shows your courses as cards. Search, a term filter, sorting and a grid or
list view appear once you have more than six courses.

1. Select **New course** and enter its name, code, academic year, and semester.
   You can also add a description and choose a colour.
2. The course opens on its **Weeks** list. Select **Upload materials** (or **Add
   materials for Week N** on a week's page).
3. Choose or drag in one or more files, select their material type, and optionally
   set a teaching week. These settings apply to every file in that upload batch.
4. Select **Upload** to start. The dialog closes and **Materials** shows each file as
   **Queued**, **Uploading**, or **Reading file**. Uploads continue when you navigate
   between pages; a failure does not stop the rest. Failed uploads have **Retry** and
   **Dismiss**.
5. Select **View text** on a file to inspect its extracted text, page or line
   references, and extraction warnings.

The sidebar under each course has **Weeks**, **Materials**, **Students**, **Schedule** and
**Settings**. **Weeks** lists every week that has materials or checkpoints, Week 1 first,
followed by the next empty week. Each week shows one status, such as
*Live · 24 of 30 answered* or *Draft ready to review · 5 questions*, and one next step.
Opening a week shows its lecture materials, its checkpoints and its insights, in that
order. Materials can be searched by filename and filtered by material type, and ready
lecture files are marked as used for drafting.

The student portal is available from the same frontend at `/student`. Students can
register at `/register` or log in at `/login` using either their
Student ID or email address. Sessions use an HTTP-only cookie and expire after seven
days. Passwords are stored as scrypt hashes; plaintext passwords are never stored.
Opening a sign-in page while already signed in offers to continue, or to log out and
switch account.

Keep the browser tab open while files are queued or uploading. Refreshing or
closing the tab clears the browser's upload queue. Course deletion is disabled
while its upload queue is active.

Use **Delete** in a file's menu in **Materials** to delete it, or **Delete course** in
**Settings** to delete the course and all its documents. Both actions ask for
confirmation and permanently remove all affected revisions, original files, extracted
content, and chunks. Deletion waits for any current ingestion to finish. **Settings**
also lets you edit the course's name, code, term, description and colour.

| Material status | Meaning |
|---|---|
| Ready | Extraction, semantic chunking, and embedding storage completed. |
| Needs review | Content was stored, but some text is missing or uncertain. |
| Failed | Processing failed; check the source file and upload it again. |
| Reading file | Extraction or embedding generation is still in progress. |

Ready indicates successful ingestion, not instructor approval. Documents ingested
before pipeline version 4 have no chunks; re-upload them to generate embeddings.

## Supported extraction

| Input | Extracted content and source references |
|---|---|
| PDF | LLM-extracted text and visual explanations per page, with page number and label. |
| TXT | LLM-extracted content with source line references. |
| MD / Markdown | LLM-extracted sections with heading ancestry and source line references. |
| PNG / JPG / JPEG | LLM-extracted text and visual explanations, with image dimensions. |

Each file can be up to **50 MiB**. PDFs can contain up to **500 pages**. Text files
must use UTF-8; a UTF-8 BOM is accepted. Markdown sections are split at headings;
text sections are limited to 12,000 characters per request. Embedded images and
external links in Markdown are not fetched.

Every PDF page is rendered at 150 DPI, capped at 20 million pixels, and sent to the
model. Images are resized to fit 2048 × 2048. TXT and Markdown content is sent as
text. All extraction uses the [OpenAI Python SDK](https://developers.openai.com/api/reference/python)
and Responses API, reusing one client per document. Requests run sequentially with
a 4,096-token output limit, a 60-second request timeout, no automatic retries, and
`store=False`. API usage charges apply to every extracted page or text section.
`OPENAI_VISION_MODEL` must support image inputs and reasoning effort `none`.

Successful extraction proceeds to chunking and embedding before being marked **Ready**.
Empty text files need review. If rendering or an API request fails, or the response
is empty or incomplete, the run fails and its original file remains available for
retry. Model output may contain mistakes; the retained original is the reference.
Long documents take longer because each page or text section requires a request.

## Documents and storage

A document is identified by its course and filename. Uploading a changed file
with the same filename in the same course creates a new revision. A different
filename creates a separate document. An unchanged completed upload is reused
when its content, metadata, extraction settings, and pipeline dependencies match.
Changing the model or pipeline version also causes the next upload to be reprocessed.
Re-upload older documents to generate chunks and embeddings. This creates a new
revision and runs extraction again; existing revisions remain available in the database.

Only a successfully extracted and embedded revision becomes active. A failed or review-needed
update preserves the previous successful active revision. The frontend displays
the latest revision, including its warnings or failure status; it does not yet
provide revision-history browsing or forced reprocessing of unchanged uploads.

Document ingestion uses four tables: `courses`, `documents`, `runs`, and `chunks`. Each run retains
the original file as `BYTEA`, together with metadata, extraction settings, and
extracted source units in JSONB. Source-unit IDs and their run IDs preserve
traceability to the original file.

Uploads are processed in memory without saving course files or preview images
to the application filesystem. PostgreSQL persists the data, so backing up the
database covers the ingested originals and content.
Each revision retains its original file and contributes to database size.

## Semantic chunks and embeddings

After extraction, `backend/src/embeddings.py` groups related neighboring content
within a document:

1. Keep each ordinary PDF page or image as one passage. For text sections and
   oversized slides, split at paragraph or sentence boundaries. Oversized individual
   passages are split at whitespace, or character boundaries when necessary.
2. Embed passages in batches of up to 32 using `text-embedding-3-small`, with
   1,536 dimensions.
3. Join a passage to the current chunk when its cosine similarity to the group's
   mean embedding is at least **0.75**, and the combined text stays within **6,000
   UTF-8 bytes**. Otherwise start a new chunk. Source order is preserved; chunks
   never cross documents.
4. Embed the final combined text of merged chunks. Single-passage chunks reuse
   their existing embedding. Store chunks and activate the revision in one transaction.

The byte limit conservatively bounds embedding inputs without adding a tokenizer
dependency. It also limits how much text a retrieval result adds to a prompt.
The similarity threshold is an initial heuristic, not a guarantee of topic boundaries;
evaluate it against your teaching materials before tuning it. These settings are
recorded in `runs.extraction.chunking` and included in the ingestion fingerprint.

This uses the existing OpenAI SDK, with no chunking framework or extra Python
dependencies. Embedding requests have a 60-second timeout and no automatic retries.
Embedding API usage is additional to extraction usage. If embedding or storage
fails, the run is Failed, no partial chunks are committed, and the previous active
revision remains intact. Review-needed extractions are not embedded.

pgvector is an extension of the **same `educatalyst` database**, not a separate database.
PostgreSQL stores the vector alongside the chunk text and its references:

```text
courses   ← documents.course references courses.id
documents ← runs.document_id references documents.id
runs      ← chunks.run_id references runs.id
```

| Data used by RAG | Where it comes from |
|---|---|
| Retrieved text and embedding | `chunks.text`, `chunks.embedding` (`vector(1536)`) |
| Chunk order and embedding model | `chunks.ordinal` (starting at 0), `chunks.embedding_model` |
| Revision, filename, material type, week, title | Join `chunks.run_id = runs.id`; read `runs.revision`, `filename`, and `metadata` |
| Course code, name, and term | Join `runs.document_id = documents.id`, then `documents.course = courses.id` |
| Page, image, line range, or heading | Match each `chunks.sources[].unit_id` to a unit in that run's `extraction.units`; read its `locator`, `title`, and `heading_path` |
| Exact extracted passage within a source unit | `sources[].start_char:end_char`, zero-based character offsets with an exclusive end |
| Original file | `runs.original` |

Source offsets refer to **LLM-extracted text**; the unit's locator points back to
the original page or source line range. A chunk spanning slides 4 and 5 carries
references to both units. Metadata is joined from the stored records, not inferred
from the vector. Deleting runs through document/course deletion cascades to chunks.

Student insights use `backend/src/retrieval.py` to embed queries using the same model
and dimensions, filter by course/week, and search only extracted active lecture versions.
The underlying cosine search follows this pattern, using psycopg parameters:

```sql
SELECT ch.id, ch.text, ch.sources, ch.run_id,
       r.filename, r.revision, r.metadata,
       1 - (ch.embedding <=> %(vector)s::vector) AS similarity
FROM chunks ch
JOIN runs r ON r.id = ch.run_id
JOIN documents d ON d.id = r.document_id AND d.active_run_id = r.id
WHERE d.course = %(course_id)s AND ch.embedding_model = %(model)s
  AND r.status = 'extracted' AND r.metadata->>'kind' = 'lecture'
  AND r.metadata->>'week' = %(week)s
ORDER BY ch.embedding <=> %(vector)s::vector
LIMIT 5;
```

Pass the query embedding as a JSON array string for `vector`, the course ID, and
`text-embedding-3-small` for `model`. pgvector supports exact cosine search immediately.
There is no approximate vector index yet; add one when measured data volume warrants it.
Retrieval is internal to student insight generation; no public search endpoint is added.

References: [OpenAI embeddings API](https://developers.openai.com/api/reference/python/resources/embeddings/methods/create)
and [pgvector documentation](https://github.com/pgvector/pgvector).

## Weekly questions and the student portal

1. Upload **lecture** documents with their **teaching week** and wait for indexing
   to finish. Older documents without embeddings must be re-uploaded first.
2. Open the week from the course's **Weeks** list and select **Draft questions**. Choose
   1–20 questions, Easy/Medium/Hard difficulty, and choose one, choose all that apply, or a
   mixture. The page lists the lecture files it will draft from. Optionally enter
   **Additional instructions** (up to 4,000 characters), then select **Draft N questions**.
   The planner follows these instructions when it chooses what to test, and the question and
   misconception writers follow them where the slides allow. They're saved for scheduled drafts.
   From Week 2 onwards, **Incorporate prior class insights** can be selected. Choose how many of the
   latest completed insight reports to use and how many of the total questions should target those
   class-level gaps and misconceptions. For example, selecting 2 uses the two latest available
   reports, even if their teaching weeks are not consecutive. Reinforcement questions run through
   the same agentic drafting pipeline in a
   separate pass, and the total checkpoint remains capped at 20 questions. Each question is labelled
   **Current week** or **Revisits Week N**.
3. The draft opens for review, one question at a time, with the correct choices, answer
   rationale and slide quotes. Badges on each option say whether it comes **From slides**,
   whether the **Slides say this is wrong**, or whether it is **Not on slides**. Each wrong
   option shows the misconception that could lead a student to it, which you can edit,
   remove or add, and you can edit the question itself. Select **Leave out** on any question
   you don't want; the publish bar says how many questions will go live, and left-out
   questions are removed when you publish. See [How drafts are written](#how-drafts-are-written).
4. On the course's **Students** page, show or copy the enrolment QR code and link (**Present
   full screen** shows it large). Students scan it, see the course, register or log in, and
   join. Enrolled students are listed on the same page and can be removed.
5. Select **Publish N questions**. The checkpoint page then shows its QR code and link,
   **Present full screen**, and how many students have answered. Only published questions
   appear at `/student/checkpoints/<share-token>` for logged-in students enrolled in the
   course. Drafts have no student link.
6. Students open the student portal, where open checkpoints are listed first, and answer
   one question per screen. For each question they choose an answer, how sure they are
   (**Not too sure**, **Fairly sure** or **Certain**), and can add a note for the instructor.
   A review step lists every answer before **Submit answers** saves the response against
   their account. Answers in progress are kept on the device until they submit. A
   checkpoint cannot be submitted twice by the same student.
7. On a course page, students see each week in order with its checkpoints: open,
   answered (with **Your answers**, showing their choices, confidence and notes without
   marking them), or missed. A checkpoint link that can't be answered says why: closed,
   already answered, or not enrolled.
8. **Close checkpoint** disables the student link and further submissions, while
   retaining existing responses. **Reopen** restores the same student link and QR code.
   Answered checkpoints remain visible to enrolled students after closure.
9. **Delete checkpoint** permanently removes the checkpoint and its saved responses
   after confirmation. Its student link stops working; other checkpoints are unaffected.

Select **Draft another checkpoint** on a week's page to draft again with different
settings. A week can hold several checkpoints; earlier ones and their links stay
unchanged and are listed on the week's page. Keep the page open while drafting. No
questions are saved if drafting fails validation, and a failure does not affect existing
checkpoints.

### How drafts are written

Drafts are written by a small team of AI agents (`backend/src/drafting.py`), using the
existing OpenAI SDK with no agent framework or extra dependency. Each agent is one call with its
own instructions and only the information it needs:

1. **Planner:** picks the concepts worth testing from the week's lecture chunks, plus two spares,
   following your format, difficulty and notes.
2. **Question writer** (one per concept, in parallel): writes the question and its correct
   answer(s) from the slides only, each with a sentence quoted word for word as proof.
3. **Misconception writer:** writes about five candidate wrong options. Each starts from a
   specific wrong idea students commonly hold, and may draw on how people usually go wrong in the
   subject, not only the slides. It also writes a one-line correction for each.
4. **Two checkers** (`backend/src/checker.py`), neither told the answer:
   - **The slide check** says what the slides make of every option, quoting the sentence it
     relied on. Code confirms each quote is really there.
   - **The misconception check** gets the options and the ideas in random order, without being told
     which idea belongs to which option, and says where each idea leads, whether it names a real
     confusion, whether a student who sat the lecture could believe it, and whether any wrong option
     is actually true.
5. **Code applies the rules:** a correct answer must be backed by a confirmed quote; a wrong option
   is dropped if the slides support it, it's true by subject knowledge, or its idea rewords it,
   points elsewhere, isn't believable or repeats another. Free checks also drop "all/none of the
   above" and giveaway words such as "always", and catch a question that repeats its answer or an
   answer that stands out by length.

If a question can't be completed, the checkers' reasons go back to the writer that owns the
problem, which fixes it or says it can't, up to twice. A concept that still can't be completed
is replaced by a spare; if none is left, the draft is smaller and the page says how many are
missing. Nothing is saved if no question passes. Each agent call has a 120-second timeout,
`store=False`, and one retry. For large weeks, each generation randomly selects 20 distinct
chunks; the review page shows when sampling occurs.

How this design was chosen, and how it compared with a single prompt and with the earlier version,
is in [`docs/evaluation.md`](docs/evaluation.md).

Misconceptions are possible explanations, never proof of what students think, and students never
see them. They are stored in `option_analysis`, apart from the question, with each option's
correction and slide-check verdict. Code shuffles the answer positions, so no AI chooses them. The
page shows **Drafting your questions** until everything has finished.

You review the draft and can edit anything before publishing. Your edits are final and
aren't checked by AI. Changing the question, options or answers clears that question's
slide quotes. After publishing, misconceptions are read-only. Check coverage and factual accuracy
before approval: the checks lower the error rate but don't guarantee correct questions.

### Schedule weekly drafts

On the drafting page, choose the question count, difficulty, and format, then select
**Schedule weekly drafts** (or open the course's **Schedule** page). The schedule starts
from those settings. Use the calendar to choose the first generation date and time,
and enter the number of weeks (1 for a single run). Each recurrence advances the
teaching week by one, keeping the same local time in the timezone shown in the dialog.
You can cancel individual pending runs on the **Schedule** page.
If reinforcement is enabled, the requested number of prior reports and reinforcement
questions are stored with the schedule. The latest eligible earlier reports are resolved
when each run executes; they must be completed, current, and contain insight cards.

Upload and index the relevant week's lecture before its scheduled time. Generated
checkpoints appear as **drafts** on their week; they still need instructor review
before publishing. Failed runs show a reason in the schedule. After fixing the issue, dismiss
the failed run and schedule another attempt.

The backend checks for due work every 30 seconds; the instructor page refreshes
schedule status every 15 seconds while work is pending. You can close the browser.
Keep the backend and database running. If the backend was stopped, overdue jobs run
when it starts again. Jobs run one at a time, and a PostgreSQL advisory lock prevents
duplicate processing across backend workers. No separate scheduler service is needed.

The question and student features use these PostgreSQL tables:

| Table | Stored data and connection |
|---|---|
| `question_sets` | Course ID, week, generation settings/model, the instructor's focus `instructions`, questions and answer keys, source snapshots, status (draft, published or closed) with `published_at` and `closed_at`, share token, per-question generation origin, and selected `reinforcement_sources`. `course_id` references `courses.id`. Older rows keep empty times. |
| `quiz_schedules` | Course ID, teaching week, generation settings, requested `reinforcement_insight_count`, legacy/resolved `reinforcement_weeks`, reinforcement-question count, scheduled time, status/error, and generated `question_set_id`. Course deletion removes its schedules. |
| `question_responses` | Submission ID, student reference, answers, correctness, confidence, clarification notes, and time. `question_set_id` references the approved set and `student_id` references `students.id`. Historical anonymous rows may have a null student reference. |
| `students` | Student ID, name, email, scrypt password hash, and creation time. Student ID and email are unique. |
| `student_enrolments` | Student-to-course links and enrolment timestamps. The student/course pair is unique. |
| `student_sessions` | Hashed session tokens, student references, expiry times, and creation times for cookie-backed authentication. |
| `instructors` | Name, email, scrypt password hash, and creation time. Email is unique. |
| `instructor_sessions` | Hashed session tokens, instructor references, expiry times, and creation times for cookie-backed authentication. |
| `course_instructors` | Instructor-to-course links. The creator of a course is linked to it; the table allows more than one instructor per course, though nothing adds a second one yet. |

Evidence snapshots preserve the exact excerpts and source references reviewed by
the instructor, even if a document is later revised or deleted. Course deletion
removes its question sets and responses as well. Published questions are immutable,
so stored answers always refer to the approved wording and answer key. Retrying a
submission with the same ID and answers does not create a duplicate.

Student endpoints require a valid student session for protected features. Question
loading and response submission additionally require enrolment in the question set’s
course. Unanswered checkpoints omit answer keys, rationales, and lecture excerpts;
after submission, the student's answered-checkpoint view includes the approved answers
and explanations, and personal reviews include cited excerpts.
Answer counts appear on the week and checkpoint pages and refresh
every few seconds while a checkpoint is live. Removing a student’s enrolment revokes access but does
not delete their saved responses; deleting a question set deletes its responses.

Select **See results** on a live or closed checkpoint to see its results. The
page shows how many enrolled students have submitted, the class average, a table of
right and wrong answers against confidence (Not too sure, Fairly sure, Certain), and for
each question how many students chose each option and their notes, without names. When a
week has more than one checkpoint, a picker switches between them. It refreshes every
5 seconds while the checkpoint is live. Each enrolled student counts once, using their
latest submission; students removed from the course are left out.

**Close week and create insights** on a week's page (or at the bottom of its results)
offers two reports, each with its own checkbox: a **Class report** for instructors and
**Personal reviews for students**. Either can be created or redone without touching the
other. Select **Read insights** on the week to see the class report. The numbers
come straight from the database and are saved with the report: how many students
responded, answers correct, how students spread, a comparison with other weeks, and
every question, hardest first. The AI adds a summary and up to five things that stood
out, with why students may have chosen those options and why it thinks so. A second AI
step reviews each draft card against the same data before the report is saved. Each
report makes two OpenAI calls unless nobody responded. The report is marked as out of
date if a checkpoint in that week is published, reopened or deleted afterwards, or if a
student is removed from the course, and students cannot see it. An existing report stays
in place while a new one is generated, and if the AI part fails the page keeps showing it
with the date it was made. On select-all questions, results also count how many students
left out each correct option.

Misconceptions appear under each option on a card, labelled **Possible misconception**,
with **AI suggested** or **Edited by you**. Code shows this text, not the AI, and removed
ones are left out of both the page and the AI's data.

When a week contains reinforcement questions, the class report also shows a separate
**Reinforcement performance** section by selected insight week. It reports response counts,
percentage correct, and confidence patterns. The AI may add a short interpretation, but these
metrics are treated as evidence about the new reinforcement questions, not proof that an earlier
class misconception has been resolved. Only class-level reports are used to generate reinforcement
questions; individual student reports are not used.

## Sample data

To try the app with a ready-made course, add a sample of IS4401 to your own database. This
needs no OpenAI key and spends no credits:

```sh
uv run --no-sync --env-file .env python -m backend.seed_sample
```

Log in as `instructor@educatalyst.local` with the password `educatalyst`. Sample students log in with
their email, such as `aisha.rahman@demo.educatalyst.local`, and the password `password123`.

To see it, start the app and open `http://127.0.0.1:3000/instructor/login`, then open IS4401.
Weeks 1 to 5 are closed with answers, Week 6 is live, and Weeks 1 to 3 have class reports.
Sign in as a sample student at `http://127.0.0.1:3000/login` to answer the Week 6 checkpoint.
The sample has no lecture files, so upload a lecture for a week before drafting new questions.

Running it again resets the sample course and its students, and leaves everything else alone.
If you already have a real IS4401 course for that term, the sample's term ends in "(sample)".
Add `--remove` to delete the sample.

## Student insights
To generate personalised student insights, select **Close week and create insights** on a
week's page and tick **Personal reviews for students**. The confirmation closes
any open checkpoints for that week; existing responses are retained. Insights are generated asynchronously for enrolled
students using `OPENAI_INSIGHT_MODEL`, and can identify learning gaps, likely
misconceptions, low-confidence correct answers, and high-confidence incorrect
answers grounded in the supplied lecture chunks.

For incorrect answers, low-confidence answers, and clarification notes, the backend
embeds the question's concept, wording, selected options, and clarification text.
It searches pgvector for the three closest lecture chunks per distinct query, using
only active document versions in the same course and teaching week with the matching
embedding model. Query embeddings are batched; no extra LLM call rewrites the queries.
Retrieval adds at most 20 distinct chunks, prioritising each query's best match, alongside
the original sources cited by the student's answered questions. Correct answers with
medium/high confidence and no note do not trigger retrieval.

The model uses this evidence to explain the student's uncertainty, leaving approved
quiz answers unchanged. It is instructed to acknowledge insufficient evidence instead
of inventing an answer. Cited excerpts and their document/page references are saved in
the existing insight JSON and shown as expandable references in the student portal.
These snapshots remain readable if a lecture is later replaced or deleted. Existing
reports remain readable; regenerate them to add retrieval and lecture references.

If an instructor reopens a checkpoint or publishes another checkpoint for a week,
existing insights for that course/week are marked **stale** and must be regenerated.
Each generated insight document also includes a model-written weekly summary, followed
by the detailed gaps and misconceptions. If reinforcement questions were included, it also contains
a separate student-specific reinforcement summary based on that student's answers, confidence, and
notes. The earlier class report is treated only as the reason those questions were selected; it is
not evidence that the student shares the class's gap or misconception. Students can still read stale insights, but they are labelled as based on an earlier
checkpoint version.

The student insights feature uses these PostgreSQL tables:

| Table | Stored data and connection |
|---|---|
| `insight_generation_jobs` | Asynchronous generation jobs for a course and teaching week, including the model, status (`queued`, `running`, `completed`, or `failed`), errors, and lifecycle timestamps. A partial unique index prevents multiple queued or running jobs for the same course and week. |
| `student_insights` | One generated insight record per student, course, and teaching week. The composite primary key is `(student_id, course_id, week)`; `student_id` references `students.id` and `course_id` references `courses.id`. The table stores the insight status (`completed`, `stale`, or `failed`), model, errors, and generated/updated timestamps. |

The `student_insights.insights` JSONB value contains a weekly summary, detailed insights,
and a `sources` array of cited chunk snapshots (`id`, `run_id`, `filename`, `text`, and
`references` with unit IDs, character offsets, and page/line locators). Each insight's
`source_ids` points to these snapshots. No new table or database migration is required.
Example of the summary and insight fields:

```json
{
  "summary": "A short weekly review addressed directly to the student.",
  "reinforcement_summary": "A separate review of reinforcement performance, or null when none were included.",
  "insights": [
    {
      "type": "gap",
      "concept": "Concept name",
      "explanation": "Detailed explanation grounded in lecture material.",
      "source_ids": ["lecture-chunk-id"],
      "source_questions": ["question-id"]
    }
  ]
}
```

Each insight is either a `gap` or `misconception`, and includes references to the
supporting lecture chunks and questions. Reopening a checkpoint or publishing another
checkpoint for the same week marks existing records as `stale`.

### Sharing with a phone during local development

A QR code containing `localhost` only works on the instructor's computer. Connect
the computer and phone to the same network. Keep the backend on `127.0.0.1:8002`,
stop the existing frontend, then run this from `apps/web`:

```sh
npm run build
npx next start --hostname 0.0.0.0 --port 3000
```

Open the instructor portal using `http://YOUR_COMPUTER_LAN_IP:3000/instructor` before showing
the enrolment QR on **Students** or a checkpoint's QR. The QR uses that address. The frontend proxies student requests
to the backend, so phones do not need direct access to PostgreSQL or FastAPI.
The network must allow devices to communicate and permit inbound port 3000.
For hosted use, open the portal through its reachable HTTPS address instead.

Instructor endpoints (`/api/instructor/...`) require an instructor session, and
endpoints for a course also require being one of its instructors; other courses
respond as not found. Anyone can register as an instructor, and the default
development instructor has a published password, so use trusted networks only.

QR codes render locally with `qrcode.react`; links are not sent to an external QR
service. Question generation uses [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Development

Frontend checks included in the repository, from `apps/web`:

```sh
npm ci
npm run typecheck
npm run test:unit
npm run build
```

Vitest covers rich-text/maths rendering and the rules that decide each week's status.
Run `npm run start` after building to serve the production frontend locally while
FastAPI and PostgreSQL are running.

Backend `tests/` and Playwright `apps/web/tests/e2e/` are ignored and are not included
in a fresh checkout. Consequently, `pytest` and `npm run test:e2e` require those local
test files; they are not deployment prerequisites. When running database tests, use
a dedicated test database and follow the fixtures supplied with that test suite.
Do not point tests at the application database.

The included Playwright configuration expects running frontend/backend servers and
uses `E2E_BASE_URL` (default `http://127.0.0.1:3011`). If you have the local specs and
setup file, install Chromium with `npx playwright install chromium` and run
`npm run test:e2e` from `apps/web`. `PW_CHROMIUM_PATH` can select an existing browser.
`backend/seed_e2e.py` supplies additional test states on top of `backend.seed_sample`
and refuses database names that do not contain `e2e`. These seeds are for isolated
local testing, not deployment.

The evaluation design and results are in [docs/evaluation.md](docs/evaluation.md),
with the rating criteria in [docs/evaluation_rubric.md](docs/evaluation_rubric.md).
`backend/evaluate.py` supports exporting option analyses, measuring rater agreement,
and checking baselines. From the repository root:

```sh
uv run --no-sync python -m backend.evaluate --help
```

Database-backed evaluation commands also need `--env-file .env` on `uv run`.
Commands that call OpenAI require the explicit `--spend-credits` flag; rating exports
and agreement calculations do not call OpenAI.

## Code map

| Location | Responsibility |
|---|---|
| `apps/web/src/app/` | Public, instructor and student routes, shared layout, and the server-side API proxy. |
| `apps/web/src/components/instructor/` | Course/week navigation, ingestion, draft review, scheduling, results and class reports. |
| `apps/web/src/components/student/` | Enrolment, checkpoints, submitted answers and personal reviews. |
| `apps/web/src/components/ui/rich-text.tsx` | Markdown and LaTeX rendering with KaTeX. |
| `backend/src/api/` | FastAPI routes, authentication checks and course ownership/enrolment enforcement. |
| `backend/src/store.py` | PostgreSQL connection, schema creation and incremental schema updates. |
| `backend/src/ingestion.py`, `extractors.py`, `vision.py`, `embeddings.py` | Versioned extraction, source references, semantic chunking and embedding storage. |
| `backend/src/questions.py` | Source selection, reinforcement context, draft persistence and checkpoint lifecycle. |
| `backend/src/drafting.py`, `checker.py` | Planner, writers, independent checks, bounded feedback loops and per-concept traces. |
| `backend/src/option_analysis.py`, `results.py`, `responses.py` | Misconception review, submissions, correctness and response statistics. |
| `backend/src/retrieval.py`, `insights.py`, `class_insights.py` | Semantic retrieval, personal reviews and class reports. |
| `backend/src/scheduler.py` | Persistent scheduled drafts and background report processing. |
| `backend/seed_sample.py`, `seed_sample_reports.json` | Local demonstration course, students, responses and saved reports. |
| `backend/evaluate.py`, `docs/` | Evaluation tooling, methodology and rubric. |
