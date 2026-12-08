"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { CalendarClock, Check, Clock, FileText, Minus, Plus, RefreshCw, TriangleAlert, Upload } from "lucide-react";
import { api } from "@/lib/api";
import type { Course, DocumentRun, QuestionSet, QuestionSetSummary, ReinforcementWeek } from "@/lib/types";
import { ErrorNotice, PageHeader, Segmented, SkeletonRows, StatusChip, useToast } from "../../ui";
import { difficultyLabel, formatLabel, plural, setsUrl } from "./shared";

const NO_LECTURE = "Upload and index lecture documents for this week first.";

// The drafting settings for one week, then one blocking request. The draft lands on its own page.
export function DraftForm({ courseId, week }: { courseId: string; week: number }) {
  const router = useRouter();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const courseUrl = `/api/instructor/courses/${courseId}`;
  const base = setsUrl(courseId);
  const { data: course, error: courseError } = useSWR<Course>(courseUrl, api);
  const { data: documents, error: documentsError } = useSWR<DocumentRun[]>(`${courseUrl}/documents`, api);
  const { data: reinforcementWeeks } = useSWR<ReinforcementWeek[]>(
    week >= 2 ? `${courseUrl}/reinforcement-weeks?week=${week}` : null,
    api,
  );
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<QuestionSetSummary["difficulty"]>("medium");
  const [format, setFormat] = useState<QuestionSetSummary["format"]>("mixed");
  const [instructions, setInstructions] = useState("");
  const [includeReinforcement, setIncludeReinforcement] = useState(false);
  const [reinforcementInsightCount, setReinforcementInsightCount] = useState(1);
  const [reinforcementCount, setReinforcementCount] = useState(2);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState("");
  // The request keeps going if the instructor follows a link away while drafting. Then the result
  // is a toast instead of pulling them back to the draft.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Drafting is one request, so leaving the page would hide the result until it lands.
  useEffect(() => {
    if (!drafting) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafting]);

  const weekLectures = (documents ?? []).filter((doc) => doc.metadata.kind === "lecture" && doc.metadata.week === week);
  const ready = weekLectures.filter((doc) => doc.status === "extracted");
  const available = reinforcementWeeks?.length ?? 0;
  const reinforcementInvalid = includeReinforcement && (
    reinforcementInsightCount < 1 || reinforcementInsightCount > available ||
    reinforcementCount < 1 || reinforcementCount > count
  );
  const noLecture = !!documents && ready.length === 0;
  const countValid = Number.isInteger(count) && count >= 1 && count <= 20;
  // The schedule dialog starts from the settings chosen here, as the scheduler used to.
  const scheduleHref = `/instructor/courses/${courseId}/schedule?` + new URLSearchParams({
    week: String(week),
    ...(countValid ? { count: String(count) } : {}),
    difficulty,
    format,
    ...(instructions.trim() ? { focus: instructions } : {}),
    ...(includeReinforcement ? { insights: `${reinforcementInsightCount},${reinforcementCount}` } : {}),
  });

  async function generate() {
    setDrafting(true);
    setError("");
    try {
      const result = await api<QuestionSet>(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          week,
          count,
          difficulty,
          format,
          instructions,
          reinforcement_insight_count: includeReinforcement ? reinforcementInsightCount : 0,
          reinforcement_weeks: [],
          reinforcement_count: includeReinforcement ? reinforcementCount : 0,
        }),
      });
      await mutate(`${base}/${result.id}`, result, { revalidate: false });
      void mutate(base);
      if (!mounted.current) {
        toast(`Week ${week} draft ready`);
        return;
      }
      toast("Draft ready");
      router.push(`/instructor/courses/${courseId}/checkpoints/${result.id}`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Couldn’t draft questions. Try again.";
      if (!mounted.current) {
        toast(`Week ${week} draft: ${message}`, "danger");
        return;
      }
      setError(message);
      setDrafting(false);
    }
  }

  const header = (
    <PageHeader
      back={{ href: `/instructor/courses/${courseId}/weeks/${week}`, label: `Week ${week}` }}
      title="New checkpoint"
      meta={<span>AI drafts the questions. You choose which ones students see.</span>}
    />
  );

  if (drafting) {
    return (
      <section className="page dq-page">
        {header}
        <div className="dq-layout">
          <div className="card dq-progress" role="status" aria-live="polite">
            <div className="dq-progress-head">
              <span className="dq-progress-mark" aria-hidden><span className="ai-dot" /></span>
              <div>
                <h2>Drafting your questions</h2>
                <p className="muted">
                  Week {week} · {plural(count, "question")} · {difficultyLabel[difficulty]} · {formatLabel[format]}
                </p>
              </div>
            </div>
            <div className="dq-bar" aria-hidden><span /></div>
            <p>Usually under a minute · keep this page open</p>
            <HowDrafting compact />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page dq-page">
      {header}
      {courseError && <ErrorNotice message={courseError.message} />}
      {error && (
        <div className="banner banner-danger dq-error" role="alert">
          <TriangleAlert size={17} aria-hidden />
          <span>{error}</span>
          {error === NO_LECTURE ? (
            <Link className="button secondary small" href={`/instructor/courses/${courseId}/materials?week=${week}`}>
              <Upload size={15} aria-hidden /> Upload materials
            </Link>
          ) : (
            <button type="button" className="button secondary small" onClick={() => void generate()}>
              <RefreshCw size={15} aria-hidden /> Try again
            </button>
          )}
        </div>
      )}
      <div className="dq-layout">
        <form
          className="card dq-form"
          onSubmit={(event) => {
            event.preventDefault();
            void generate();
          }}
        >
          <section className="dq-step">
            <h2><span className="dq-num">1</span> Will draft from</h2>
            {documentsError && <ErrorNotice message={documentsError.message} />}
            {!documents && !documentsError && <SkeletonRows rows={1} label="Loading lecture files" />}
            {documents && weekLectures.length > 0 && (
              <ul className="dq-files">
                {weekLectures.map((doc) => (
                  <li key={doc.id}>
                    <FileText size={16} aria-hidden />
                    <span className="dq-file-name">{doc.filename}</span>
                    <LectureChip status={doc.status} />
                  </li>
                ))}
              </ul>
            )}
            {noLecture ? (
              <div className="banner banner-warning">
                <TriangleAlert size={17} aria-hidden />
                <span>
                  {weekLectures.length ? "No Week " + week + " lecture is ready yet. " : "Upload and process this week’s lecture first. "}
                  <Link className="dq-link" href={`/instructor/courses/${courseId}/materials?week=${week}`}>Open materials</Link>
                </span>
              </div>
            ) : (
              <p className="field-hint">Every ready Week {week} lecture is used. Tutorials, readings and other file types aren’t.</p>
            )}
          </section>

          <section className="dq-step">
            <h2><span className="dq-num">2</span> Shape</h2>
            <div className="dq-shape">
              <div className="dq-field">
                <label htmlFor="dq-count">Questions</label>
                <div className="dq-stepper">
                  <button type="button" className="icon-button" aria-label="Fewer questions" disabled={count <= 1} onClick={() => setCount((value) => Math.max(1, value - 1))}>
                    <Minus size={16} />
                  </button>
                  <input
                    id="dq-count"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={20}
                    required
                    value={Number.isNaN(count) ? "" : count}
                    onChange={(event) => setCount(Number(event.target.value))}
                  />
                  <button type="button" className="icon-button" aria-label="More questions" disabled={count >= 20} onClick={() => setCount((value) => Math.min(20, value + 1))}>
                    <Plus size={16} />
                  </button>
                </div>
                <span className="field-hint">1 to 20</span>
              </div>
              <div className="dq-field">
                <span className="dq-label">Difficulty</span>
                <Segmented
                  label="Difficulty"
                  value={difficulty}
                  onChange={setDifficulty}
                  options={(["easy", "medium", "hard"] as const).map((value) => ({ value, label: difficultyLabel[value] }))}
                />
              </div>
            </div>
            <div className="dq-field">
              <span className="dq-label">Question type</span>
              <Segmented
                label="Question type"
                value={format}
                onChange={setFormat}
                options={(["mixed", "mcq", "mrq"] as const).map((value) => ({ value, label: formatLabel[value] }))}
              />
            </div>

            {week >= 2 && (
              <div className="dq-reinforce">
                <label className="dq-check">
                  <input
                    type="checkbox"
                    checked={includeReinforcement}
                    disabled={!available}
                    onChange={(event) => {
                      setIncludeReinforcement(event.target.checked);
                      if (event.target.checked && reinforcementInsightCount < 1) setReinforcementInsightCount(1);
                    }}
                  />
                  <span>
                    <strong>Incorporate prior class insights</strong>
                    <span className="field-hint">
                      {available
                        ? "Some questions revisit what students struggled with in earlier weeks’ class reports."
                        : "No completed class insight reports are available for earlier weeks."}
                    </span>
                  </span>
                </label>
                {includeReinforcement && (
                  <div className="dq-shape">
                    <label className="field">
                      Previous insights to incorporate
                      <input
                        type="number"
                        min={1}
                        max={available || 1}
                        value={reinforcementInsightCount}
                        onChange={(event) => setReinforcementInsightCount(Number(event.target.value))}
                      />
                      <span className="field-hint">
                        There {available === 1 ? "is" : "are"} {plural(available, "previous insight")} available.
                      </span>
                    </label>
                    <label className="field">
                      Reinforcement learning questions
                      <input
                        type="number"
                        min={1}
                        max={count}
                        value={reinforcementCount}
                        onChange={(event) => setReinforcementCount(Number(event.target.value))}
                      />
                      <span className="field-hint">This contributes to the total question count.</span>
                    </label>
                  </div>
                )}
              </div>
            )}

            <label className="field">
              <span>Anything to focus on? <span className="muted dq-optional">optional</span></span>
              <textarea
                rows={3}
                maxLength={4000}
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder="e.g. Focus on practical applications and common misconceptions."
              />
            </label>
          </section>

          <footer className="dq-footer">
            <span className="muted dq-footer-note">
              <Clock size={15} aria-hidden /> Usually under a minute · keep this page open
            </span>
            <button className="button primary" disabled={!course || noLecture || !countValid || reinforcementInvalid}>
              <span className="ai-dot" aria-hidden />
              Draft {countValid ? plural(count, "question") : "questions"}
            </button>
          </footer>
        </form>

        <aside className="dq-aside">
          <div className="card dq-aside-card">
            <HowDrafting />
          </div>
          <div className="card dq-aside-card">
            <h2>Draft every week</h2>
            <p className="muted">Set a time and the draft is waiting for you, ready to review.</p>
            <Link className="button secondary" href={scheduleHref}>
              <CalendarClock size={16} aria-hidden /> Schedule weekly drafts
            </Link>
          </div>
        </aside>
      </div>
    </section>
  );
}

function LectureChip({ status }: { status: DocumentRun["status"] }) {
  if (status === "extracted") return <StatusChip tone="success" icon={<Check size={13} strokeWidth={2.6} />}>Ready</StatusChip>;
  if (status === "processing") return <StatusChip tone="neutral" icon="spinner">Reading</StatusChip>;
  if (status === "needs_review") return <StatusChip tone="warning" icon={<TriangleAlert size={13} />}>Needs review</StatusChip>;
  return <StatusChip tone="danger" icon={<TriangleAlert size={13} />}>Failed</StatusChip>;
}

// A static note: the stages run side by side for each concept, so there's no live progress to show.
function HowDrafting({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`dq-how ${compact ? "is-compact" : ""}`}>
      <h2>How drafting works</h2>
      <ol>
        <li><strong>A planner</strong> picks the concepts worth testing in your lecture, plus two spares.</li>
        <li><strong>Writers</strong> draft each question with its answer, then wrong options that each catch a named misconception.</li>
        <li><strong>Two AI checkers</strong>, neither shown the answer, check every option against your slides and check the misconceptions.</li>
        <li><strong>A referee</strong> applies fixed rules to keep or drop each option. A question gets up to two rounds of fixes, and a spare concept takes the place of one that still fails.</li>
      </ol>
      {compact && <p className="field-hint">These steps run side by side for each concept, so there is no step-by-step progress to show.</p>}
    </div>
  );
}
