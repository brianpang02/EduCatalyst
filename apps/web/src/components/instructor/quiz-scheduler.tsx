"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { CheckCircle2, Clock3, FileQuestion, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import type { QuestionSetSummary, QuizSchedule } from "@/lib/types";
import { Dialog, ErrorNotice, StatusChip, useToast } from "../ui";
import { difficultyLabel, formatLabel } from "./questions/shared";

export type DraftSettings = {
  week: number;
  count: number;
  difficulty: string;
  format: string;
  instructions: string;
  reinforcement_insight_count: number;
  reinforcement_weeks: number[];
  reinforcement_count: number;
};

export type ScheduleRow = QuizSchedule;


export function schedulesKey(courseId: string) {
  return `/api/instructor/courses/${courseId}/quiz-schedules`;
}

// Polls every 15 s while a run is waiting or generating, as before.
export function useSchedules(courseId: string, onChange?: () => void) {
  const completed = useRef("");
  return useSWR<ScheduleRow[]>(schedulesKey(courseId), api, {
    refreshInterval: (rows) => (rows?.some((row) => ["scheduled", "running"].includes(row.status)) ? 15000 : 0),
    onSuccess: (rows) => {
      const ids = rows.map((row) => row.question_set_id || "").join(",");
      if (completed.current !== ids) {
        completed.current = ids;
        onChange?.();
      }
    },
  });
}

function settingsSummary(row: Pick<DraftSettings, "count" | "difficulty" | "format" | "reinforcement_count" | "reinforcement_insight_count" | "reinforcement_weeks">) {
  const insightWeeks = row.reinforcement_insight_count || row.reinforcement_weeks.length;
  return [
    `${row.count} ${row.count === 1 ? "question" : "questions"}`,
    difficultyLabel[row.difficulty as QuestionSetSummary["difficulty"]] ?? row.difficulty,
    formatLabel[row.format as QuestionSetSummary["format"]] ?? row.format,
    row.reinforcement_count > 0 && `${row.reinforcement_count} from ${insightWeeks} earlier insight report${insightWeeks === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ");
}

function runTime(value: string) {
  return new Date(value).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// One row per scheduled week. A finished run links to the checkpoint it made, and says
// what became of it when the checkpoint list is known.
export function ScheduleList({ courseId, schedules, sets, onChanged }: {
  courseId: string;
  schedules: ScheduleRow[];
  sets?: QuestionSetSummary[];
  onChanged: () => Promise<unknown> | void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const rows = [...schedules].sort((a, b) => a.week - b.week || a.run_at.localeCompare(b.run_at));

  async function remove(row: ScheduleRow) {
    setBusy(row.id);
    try {
      await api(`${schedulesKey(courseId)}/${row.id}`, { method: "DELETE" });
      await onChanged();
      toast(row.status === "failed" ? "Dismissed" : `Week ${row.week} schedule cancelled`);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Couldn't remove this schedule. Try again.", "danger");
    } finally {
      setBusy(null);
    }
  }

  return (
    <ul className="schedule-rows">
      {rows.map((row) => {
        const set = row.question_set_id ? sets?.find((item) => item.id === row.question_set_id) : undefined;
        return (
          <li key={row.id} className="schedule-item">
            <div className="schedule-item-main">
              <strong className="schedule-week">Week {row.week}</strong>
              <div className="schedule-item-text">
                <span className="schedule-time">{runTime(row.run_at)}</span>
                <span className="schedule-settings">{settingsSummary(row)}</span>
                {row.instructions && <span className="schedule-focus">Focus: “{row.instructions}”</span>}
                {row.error && <span className="schedule-error" role="alert">{row.error}</span>}
              </div>
            </div>
            <div className="schedule-item-side">
              <ScheduleChip row={row} set={set} setsKnown={!!sets} />
              {row.question_set_id && (!sets || set) && (
                <Link className={`button small ${set?.status === "draft" || !set ? "primary" : "secondary"}`} href={`/instructor/courses/${courseId}/checkpoints/${row.question_set_id}`}>
                  {set && set.status !== "draft" ? "Open checkpoint" : "Review draft"}
                </Link>
              )}
              {["scheduled", "failed"].includes(row.status) && (
                <button
                  className="button ghost small"
                  disabled={busy !== null}
                  aria-label={`${row.status === "failed" ? "Dismiss" : "Cancel"} week ${row.week} schedule`}
                  onClick={() => void remove(row)}
                >
                  {busy === row.id ? "Removing…" : row.status === "failed" ? "Dismiss" : "Cancel"}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ScheduleChip({ row, set, setsKnown }: { row: ScheduleRow; set?: QuestionSetSummary; setsKnown: boolean }) {
  if (row.status === "scheduled") return <StatusChip tone="neutral" icon={<Clock3 size={14} aria-hidden />}>Scheduled</StatusChip>;
  if (row.status === "running") return <StatusChip tone="ai" icon="spinner">Generating</StatusChip>;
  if (row.status === "failed") return <StatusChip tone="danger" icon={<XCircle size={14} aria-hidden />}>Failed</StatusChip>;
  if (set?.status === "published") return <StatusChip tone="live">Live</StatusChip>;
  if (set?.status === "closed") return <StatusChip tone="closed" icon={<CheckCircle2 size={14} aria-hidden />}>Closed</StatusChip>;
  if (!row.question_set_id || (setsKnown && !set)) return <StatusChip tone="neutral" icon={<FileQuestion size={14} aria-hidden />}>Draft deleted</StatusChip>;
  return <StatusChip tone="primary" icon={<CheckCircle2 size={14} aria-hidden />}>Draft ready</StatusChip>;
}

// Settings the dialog starts from, when it is opened from the drafting page.
export type ScheduleStart = {
  count?: number;
  difficulty?: string;
  format?: string;
  instructions?: string;
  withInsights?: boolean;
  insightCount?: number;
  insightQuestions?: number;
};

// Creates one schedule row per week, with its own drafting settings.
export function ScheduleDialog({ courseId, initialWeek = 1, start = {}, onClose, onSaved }: {
  courseId: string;
  initialWeek?: number;
  start?: ScheduleStart;
  onClose: () => void;
  onSaved: (rows: ScheduleRow[]) => void;
}) {
  const toast = useToast();
  const [week, setWeek] = useState(initialWeek);
  const [count, setCount] = useState(start.count ?? 5);
  const [difficulty, setDifficulty] = useState(start.difficulty ?? "medium");
  const [format, setFormat] = useState(start.format ?? "mixed");
  const [instructions, setInstructions] = useState(start.instructions ?? "");
  const [withInsights, setWithInsights] = useState(start.withInsights ?? false);
  const [insightCount, setInsightCount] = useState(start.insightCount ?? 1);
  const [insightQuestions, setInsightQuestions] = useState(start.insightQuestions ?? 2);
  const [date, setDate] = useState("");
  const [repeat, setRepeat] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data: available } = useSWR<{ week: number }[]>(
    week >= 2 ? `/api/instructor/courses/${courseId}/reinforcement-weeks?week=${week}` : null,
    api,
  );
  const startWeek = week;
  const lastWeek = startWeek + repeat - 1;
  const reinforcing = withInsights && week >= 2 && !!available?.length;
  const chosen: DraftSettings = {
    week,
    count,
    difficulty,
    format,
    instructions,
    reinforcement_insight_count: reinforcing ? insightCount : 0,
    reinforcement_weeks: [],
    reinforcement_count: reinforcing ? insightQuestions : 0,
  };
  const invalidInsights = reinforcing && (insightCount < 1 || insightCount > (available?.length ?? 0) || insightQuestions < 1 || insightQuestions > count);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const rows = await api<ScheduleRow[]>(schedulesKey(courseId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...chosen, run_at: new Date(date).toISOString(), timezone: zone, repeat_weeks: repeat }),
      });
      onSaved(rows);
      toast(repeat === 1 ? "Draft scheduled" : `${repeat} weekly drafts scheduled`);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save the schedule. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Schedule weekly drafts" onClose={onClose} busy={busy} wide>
      <form onSubmit={save}>
        <div className="form-body">
          <div className="form-grid schedule-settings-grid">
            <label className="field">
              First teaching week
              <input type="number" min={1} max={52} required value={week} disabled={busy} onChange={(event) => setWeek(Number(event.target.value))} />
            </label>
            <label className="field">
              Questions
              <input type="number" min={1} max={20} required value={count} disabled={busy} onChange={(event) => setCount(Number(event.target.value))} />
            </label>
            <label className="field">
              Difficulty
              <select value={difficulty} disabled={busy} onChange={(event) => setDifficulty(event.target.value)}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
            <label className="field">
              Question type
              <select value={format} disabled={busy} onChange={(event) => setFormat(event.target.value)}>
                <option value="mixed">{formatLabel.mixed}</option>
                <option value="mcq">{formatLabel.mcq}</option>
                <option value="mrq">{formatLabel.mrq}</option>
              </select>
            </label>
          </div>
          {week >= 2 && (
            <div className="schedule-insights">
              <label className="choice-inline">
                <input type="checkbox" checked={withInsights} disabled={busy || !available?.length} onChange={(event) => setWithInsights(event.target.checked)} />
                Incorporate prior class insights
              </label>
              {!available?.length ? (
                <span className="field-hint">No completed class insight reports are available for earlier weeks.</span>
              ) : withInsights && (
                <div className="form-grid">
                  <label className="field">
                    Previous insights to incorporate
                    <input type="number" min={1} max={available.length} value={insightCount} disabled={busy} onChange={(event) => setInsightCount(Number(event.target.value))} />
                    <span className="field-hint">
                      {available.length} earlier report{available.length === 1 ? " is" : "s are"} available now.
                    </span>
                  </label>
                  <label className="field">
                    Reinforcement learning questions
                    <input type="number" min={1} max={count} value={insightQuestions} disabled={busy} onChange={(event) => setInsightQuestions(Number(event.target.value))} />
                    <span className="field-hint">This contributes to the total question count.</span>
                  </label>
                </div>
              )}
            </div>
          )}
          <label className="field">
            <span>Focus <span className="optional">Optional</span></span>
            <textarea
              rows={2}
              maxLength={4000}
              value={instructions}
              disabled={busy}
              onChange={(event) => setInstructions(event.target.value)}
              placeholder="e.g. Focus on practical applications and common misconceptions."
            />
          </label>
          <div className="form-grid">
            <label className="field">
              First generation date and time
              <input type="datetime-local" required value={date} disabled={busy} onChange={(event) => setDate(event.target.value)} />
            </label>
            <label className="field">
              Number of weeks
              <input type="number" min={1} max={53 - startWeek} required value={repeat} disabled={busy} onChange={(event) => setRepeat(Number(event.target.value))} />
            </label>
          </div>
          <p className="field-hint">
            {repeat > 1 ? `Drafts Weeks ${startWeek} to ${lastWeek}` : `Drafts Week ${startWeek}`}, running weekly at this time in {zone} and
            advancing the teaching week each time. Choose 1 for a single run. Upload and index each week’s lecture before its scheduled date.
            You still review every draft before it goes live.
          </p>
          {error && <ErrorNotice message={error} />}
        </div>
        <div className="dialog-footer">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy || invalidInsights}>
            {busy ? "Saving…" : "Save schedule"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
