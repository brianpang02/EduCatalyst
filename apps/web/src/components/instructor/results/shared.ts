import type { ConfidenceCounts, ConfidenceLevel } from "@/lib/types";

// Low to high, the same order as the confidence table, so bars and keys read the same way.
export const levels: ConfidenceLevel[] = ["low", "medium", "high"];
export const outcomes = ["right", "wrong"] as const;

// What students saw when they picked a confidence. Stored values stay low, medium and high.
export const confidenceLabel: Record<ConfidenceLevel, string> = {
  low: "Not too sure",
  medium: "Fairly sure",
  high: "Certain",
};

export function percent(part: number, whole: number) {
  return whole ? Math.round((part / whole) * 100) : 0;
}

export function total(counts: ConfidenceCounts) {
  return counts.low + counts.medium + counts.high;
}

export function letter(index: number) {
  return String.fromCharCode(65 + index);
}

export function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// The tooltip on an option bar, most confident first.
export function confidenceTitle(counts: ConfidenceCounts) {
  return `${counts.high} certain, ${counts.medium} fairly sure, ${counts.low} not too sure`;
}

export function resultsHref(courseId: string, setId: string, position?: number) {
  return `/instructor/courses/${courseId}/checkpoints/${setId}/results${position ? `#question-${position}` : ""}`;
}

export function insightsHref(courseId: string, week: number, create = false) {
  return `/instructor/courses/${courseId}/weeks/${week}/insights${create ? "?create=1" : ""}`;
}
