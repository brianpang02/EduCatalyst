import type { OptionAnalysis, Question, QuestionSet, QuestionSetSummary } from "@/lib/types";

export const difficultyLabel: Record<QuestionSetSummary["difficulty"], string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

export const formatLabel: Record<QuestionSetSummary["format"], string> = {
  mixed: "Mixed",
  mcq: "Choose one",
  mrq: "Choose all that apply",
};

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const letter = (index: number) => String.fromCharCode(65 + index);

export function setsUrl(courseId: string) {
  return `/api/instructor/courses/${courseId}/question-sets`;
}

// "Checkpoint 2" counts the week's checkpoints oldest first, the same way the breadcrumb does.
export function checkpointNumber(sets: QuestionSetSummary[] | undefined, set: Pick<QuestionSetSummary, "id" | "week">) {
  const sameWeek = (sets ?? [])
    .filter((item) => item.week === set.week)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const index = sameWeek.findIndex((item) => item.id === set.id);
  return index < 0 ? null : index + 1;
}

export type ReinforcementSource = NonNullable<QuestionSet["reinforcement_sources"]>[number];
export type CheckpointSet = QuestionSet;

// What the slide check found for one option, as the badge on that option shows it.
export type Provenance =
  | { kind: "supports" | "says-wrong"; quote: string; location: string | null; page: string | null }
  | { kind: "not-on-slides" }
  | null;

// Sample rows and edited questions were never checked, so they get no badge.
export function provenance(row: OptionAnalysis | null | undefined, correct: boolean): Provenance {
  if (!row) return null;
  if (row.source) {
    return {
      kind: correct ? "supports" : "says-wrong",
      quote: plainQuote(row.source.quote),
      location: row.source.location,
      page: pageOf(row.source.location),
    };
  }
  return row.source_checked ? { kind: "not-on-slides" } : null;
}

// Lecture text is Markdown, and quotes can keep its marks.
export function plainQuote(quote: string) {
  return quote.replace(/[*`]/g, "").replace(/^\s*[-#]+\s+/gm, "").replace(/\s+/g, " ").trim();
}

// "Lecture 7 LLM Agents.pdf, p. 11" gives "p. 11". Other locations are shown whole.
function pageOf(location: string | null) {
  if (!location) return null;
  const match = location.match(/,\s*([^,]+)$/);
  return match ? match[1] : location;
}

// A question went through the two checkers when any option was checked against the slides.
// An edit clears that, so edited questions never claim it.
export function wasChecked(question: Question, rows: OptionAnalysis[] | undefined) {
  return !question.edited && !!rows?.some((row) => row.source_checked);
}

export function hasNotOnSlides(question: Question, rows: OptionAnalysis[] | undefined) {
  return question.options.some((_, index) => provenance(rows?.[index], question.correct_indices.includes(index))?.kind === "not-on-slides");
}

export function studentLink(token: string) {
  return typeof window === "undefined" ? "" : `${window.location.origin}/student/checkpoints/${token}`;
}

// The clipboard API only works on secure pages, and the demo runs over plain http on the
// network address, so this falls back to the browser's copy command.
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {}
  area.remove();
  return copied;
}
