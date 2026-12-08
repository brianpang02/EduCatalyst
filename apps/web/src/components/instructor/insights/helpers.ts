import type { ClassInsightCard, ClassInsightQuestion, ClassInsightWeek } from "@/lib/types";
import { letter, plural } from "../results/shared";

export function isGenerating(status: string | null | undefined) {
  return status === "queued" || status === "running";
}

export function basisLabel(card: ClassInsightCard) {
  const notes = plural(card.note_ids.length, "student note");
  if (card.basis === "cant_tell") return "Can’t tell";
  if (card.basis === "notes_and_wording") return `From option wording and ${notes}`;
  if (card.basis === "question_wording") return card.note_ids.length ? `From question wording and ${notes}` : "From question wording";
  return "From option wording";
}

// Whichever is larger: the most-chosen wrong option, or the correct option most often left out.
export function mainMistake(question: ClassInsightQuestion) {
  const options = question.options.map((option, index) => ({ ...option, index }));
  const chosen = options
    .filter((option) => !option.correct && option.count > 0)
    .sort((a, b) => b.count - a.count)[0];
  const missed = question.type === "mrq"
    ? options
      .filter((option) => option.correct && (option.missed_count ?? 0) > 0)
      .sort((a, b) => (b.missed_count ?? 0) - (a.missed_count ?? 0))[0]
    : undefined;
  if (missed && (missed.missed_count ?? 0) > (chosen?.count ?? 0)) {
    return `Left out ${letter(missed.index)} · ${missed.missed_count}`;
  }
  return chosen ? `Chose ${letter(chosen.index)} · ${chosen.count}` : "–";
}

export function difficultyMix(week: ClassInsightWeek) {
  const mix = (["easy", "medium", "hard"] as const)
    .filter((level) => week.difficulty_mix[level] > 0)
    .map((level) => `${week.difficulty_mix[level]} ${level}`);
  return week.checkpoint_count === 1
    ? `${mix[0]} checkpoint`
    : `${plural(week.checkpoint_count, "checkpoint")}: ${mix.join(", ")}`;
}

// Whether a card's questions came from this week's lectures, from earlier weeks' insights, or both.
export function questionOrigin(questions: ClassInsightQuestion[]) {
  const hasCurrent = questions.some((question) => question.generation_origin !== "reinforcement");
  const insightWeeks = [...new Set(questions.flatMap((question) => question.reinforcement_weeks ?? []))].sort((a, b) => a - b);
  const weeks = `insight week${insightWeeks.length === 1 ? "" : "s"} ${insightWeeks.join(", ")}`;
  if (hasCurrent && insightWeeks.length > 0) return `Current and ${weeks}`;
  if (insightWeeks.length > 0) return weeks[0].toUpperCase() + weeks.slice(1);
  return "Current week";
}
