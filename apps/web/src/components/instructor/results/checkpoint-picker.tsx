import Link from "next/link";
import { Lock } from "lucide-react";
import type { QuestionSetSummary } from "@/lib/types";
import { resultsHref } from "./shared";

const byCreated = (a: QuestionSetSummary, b: QuestionSetSummary) =>
  a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

// "Checkpoint N" counts every set in the week, oldest first, the same as the breadcrumb and week page.
export function weekCheckpoints(sets: QuestionSetSummary[] | undefined, week: number) {
  return (sets ?? [])
    .filter((set) => set.week === week)
    .sort(byCreated)
    .map((set, index) => ({ ...set, label: `Checkpoint ${index + 1}` }));
}

export type WeekCheckpoint = ReturnType<typeof weekCheckpoints>[number];

// Only shown when the week has two or more checkpoints with results.
export function CheckpointPicker({ courseId, checkpoints, current }: {
  courseId: string;
  checkpoints: WeekCheckpoint[];
  current: string;
}) {
  const withResults = checkpoints.filter((set) => set.status !== "draft");
  if (withResults.length < 2) return null;
  return (
    <nav className="rs-picker" aria-label="Checkpoints this week">
      <span className="rs-picker-label">Checkpoint</span>
      <div className="rs-picker-options">
        {withResults.map((set) => (
          <Link
            key={set.id}
            href={resultsHref(courseId, set.id)}
            aria-current={set.id === current ? "page" : undefined}
            className={set.id === current ? "is-current" : ""}
          >
            {set.status === "published"
              ? <span className="rs-live-dot" aria-hidden />
              : <Lock size={12} aria-hidden />}
            {set.label} · {set.status === "published" ? "Live" : "Closed"}
          </Link>
        ))}
      </div>
    </nav>
  );
}
