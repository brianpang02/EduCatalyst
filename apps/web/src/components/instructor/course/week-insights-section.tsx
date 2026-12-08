"use client";

import Link from "next/link";
import useSWR from "swr";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { api, formatDateTime } from "@/lib/api";
import type { ClassInsightReport, InstructorInsightStatus, QuestionSetSummary } from "@/lib/types";
import { AiDot, SkeletonText } from "../../ui";
import { courseBase, coursePath, plural } from "./course-data";
import { RichText } from "@/components/ui/rich-text";

const busy = (status: string | null | undefined) => status === "queued" || status === "running";

export type InsightsState = "none" | "unavailable" | "writing" | "ready" | "stale" | "failed";

// The plain status of section 3, matching the week's status rules (PLAN.md section 4).
export function insightsState(row: InstructorInsightStatus | undefined, sets: QuestionSetSummary[]): InsightsState {
  const classStatus = row?.class_status ?? null;
  const students = row?.insight_status ?? null;
  if (classStatus === "stale" || students === "stale") return "stale";
  // A ready class report wins over failed personal reviews; the ready card says which failed.
  if (classStatus === "failed" || (classStatus !== "completed" && !busy(row?.status) && (row?.status === "failed" || students === "failed"))) return "failed";
  if (busy(classStatus) || busy(row?.status) || row?.student_reviews?.running) return "writing";
  if (classStatus === "completed" || students === "completed" || row?.status === "completed") return "ready";
  return sets.some((set) => set.status !== "draft") ? "none" : "unavailable";
}

// Section 3 of the week page: create, follow, read or recreate the week's insights. Creating and
// recreating open the insights page, which asks which reports to write.
export function WeekInsightsSection({ courseId, week, row, sets, state }: {
  courseId: string;
  week: number;
  row: InstructorInsightStatus | undefined;
  sets: QuestionSetSummary[];
  state: InsightsState;
}) {
  const page = `${coursePath(courseId)}/weeks/${week}/insights`;
  const hasClassReport = row?.class_status === "completed" || row?.class_status === "stale";
  // The summary sentence only matters once a report exists.
  const report = useSWR<ClassInsightReport>(hasClassReport ? `${courseBase(courseId)}/weeks/${week}/class-insights` : null, api);
  const reviews = row?.student_reviews;
  const live = sets.filter((set) => set.status === "published");
  const numbers = report.data?.numbers;
  const facts = [
    numbers && `${numbers.responded_count} of ${numbers.enrolled_count} answered`,
    numbers?.percent_correct != null && `${Math.round(numbers.percent_correct)}% correct`,
    reviews && reviews.completed > 0 && plural(reviews.completed, "personal review"),
  ].filter(Boolean);

  if (state === "unavailable") {
    return (
      <div className="card week-panel">
        <p className="muted">Insights can be created once a checkpoint for Week {week} has been published.</p>
      </div>
    );
  }

  if (state === "none") {
    const others = sets.filter((set) => set.status !== "draft").length;
    return (
      <div className="card week-panel insights-cta">
        <div>
          <h3>Close the week and create insights</h3>
          <p className="muted">
            {live.length > 0 ? `Closes ${live.length === 1 ? "the live checkpoint" : `${live.length} live checkpoints`}, then writes` : "Writes"} a class report on{" "}
            {others === 1 ? "the checkpoint" : `all ${others} checkpoints`}. You choose whether each student who answered also gets a personal review.
          </p>
        </div>
        <Link className="button primary" href={`${page}?create=1`}>
          <AiDot />
          {live.length > 0 ? "Close week and create insights" : "Create insights"}
        </Link>
      </div>
    );
  }

  if (state === "writing") {
    return (
      <div className="card week-panel insights-writing" role="status">
        <span className="chip-spinner" aria-hidden />
        <div>
          <h3>Creating insights…</h3>
          <p className="muted">
            {busy(row?.class_status) ? "Writing the class report. " : ""}
            {reviews?.running ? `Personal reviews · ${reviews.completed} of ${reviews.enrolled} ready. ` : ""}
            You can leave this page while it is written.
          </p>
        </div>
        <Link className="button secondary" href={page}>
          Open insights
        </Link>
      </div>
    );
  }

  if (state === "stale") {
    return (
      <div className="card week-panel insights-stale">
        <span className="insights-icon tone-warning" aria-hidden>
          <RefreshCw size={15} />
        </span>
        <div>
          <h3>Out of date · a checkpoint changed after this report was made</h3>
          <p className="muted">The old report stays readable until the new one is ready.</p>
        </div>
        <div className="insights-actions">
          <Link className="button secondary" href={page}>
            Read old report
          </Link>
          <Link className="button primary" href={`${page}?create=1`}>
            <RefreshCw size={15} />
            Recreate
          </Link>
        </div>
      </div>
    );
  }

  if (state === "failed") {
    const classOk = row?.class_status === "completed";
    const failedReviews = reviews?.failed ?? 0;
    return (
      <div className="card week-panel insights-failed">
        <span className="insights-icon tone-danger" aria-hidden>
          <AlertTriangle size={15} />
        </span>
        <div>
          <h3>{classOk ? "Some insights couldn't be created" : "Insights couldn't be created"}</h3>
          <p className="muted">
            {classOk
              ? `The class report is ready.${failedReviews ? ` ${plural(failedReviews, "personal review")} couldn't be written.` : " The personal reviews couldn't be written."}`
              : (row?.error ?? "The class report couldn't be written.")}
          </p>
        </div>
        <div className="insights-actions">
          {classOk && (
            <Link className="button secondary" href={page}>
              Read insights
            </Link>
          )}
          <Link className="button primary" href={`${page}?create=1`}>
            Try again
          </Link>
        </div>
      </div>
    );
  }

  // Ready.
  const reviewsFailed = !busy(row?.status) && (row?.insight_status === "failed" || row?.status === "failed" || (reviews?.failed ?? 0) > 0);
  const at = report.data?.completed_at ?? row?.class_completed_at ?? row?.generated_at;
  return (
    <div className="card week-panel insights-ready">
      <p className="insights-label">
        <AiDot />
        {hasClassReport ? "Class report" : "Personal reviews"}
        {at ? ` · ${formatDateTime(at)}` : ""}
      </p>
      {hasClassReport &&
        (report.isLoading ? (
          <SkeletonText lines={2} label="Loading the report summary" />
        ) : report.data?.report?.summary ? (
          <p className="insights-summary"><RichText text={report.data.report.summary} /></p>
        ) : null)}
      <div className="insights-actions">
        <Link className="button primary" href={page}>
          Read insights
        </Link>
        {facts.length > 0 && <span className="muted">{facts.join(" · ")}</span>}
      </div>
      {reviewsFailed && (
        <p className="insights-review-failed">
          <AlertTriangle size={15} aria-hidden />
          <span>
            {reviews?.failed ? `${plural(reviews.failed, "personal review")} couldn't be written.` : "The personal reviews couldn't be written."}{" "}
            <Link href={`${page}?create=1`}>Try again</Link>
          </span>
        </p>
      )}
    </div>
  );
}
