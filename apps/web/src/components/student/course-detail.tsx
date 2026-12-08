"use client";

import Link from "next/link";
import useSWR from "swr";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, Info, Lock, Play, RefreshCw, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import type {
  InsightSummary,
  StudentAnsweredCoursePageData,
  StudentCoursePageData,
  StudentQuestionSetSummary,
} from "@/lib/types";
import { AiDot, EmptyState, PageHeader, Segmented, Skeleton, SkeletonRows, StatusChip } from "../ui";
import { CourseDot, LoadFailed, StudentPage, shortDate, useLoginRedirect } from "./shared";

type View = "all" | "open" | "answered";
type Checkpoint = {
  id: string;
  kind: "open" | "missed" | "answered";
  week: number;
  questionCount: number;
  difficulty: StudentQuestionSetSummary["difficulty"];
  format: StudentQuestionSetSummary["format"];
  // When it was shared with students; older sets only have a created date.
  openedAt: string;
  answeredAt?: string;
  shareToken?: string;
  number?: number;
};
type Week = { week: number; checkpoints: Checkpoint[]; review?: InsightSummary };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
// The checkpoint's question type, in the words the instructor chose it by.
const FORMAT_LABEL: Record<Checkpoint["format"], string> = { mixed: "Mixed", mcq: "Choose one", mrq: "Choose all that apply" };
const DIFFICULTY_LABEL: Record<Checkpoint["difficulty"], string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

export function StudentCourseDetail({ courseId }: { courseId: string }) {
  const [view, setView] = useState<View>("all");
  const [weekFilter, setWeekFilter] = useState("all");
  const course = useSWR<StudentCoursePageData>(`/api/student/courses/${courseId}/question-sets`, api, { shouldRetryOnError: false });
  const answered = useSWR<StudentAnsweredCoursePageData>(`/api/student/courses/${courseId}/answered-question-sets`, api, { shouldRetryOnError: false });
  const reviews = useSWR<{ course: StudentCoursePageData["course"]; insights: InsightSummary[] }>(
    `/api/student/courses/${courseId}/insights`, api, { shouldRetryOnError: false },
  );
  const pageError = course.error || answered.error || reviews.error;
  const validating = course.isValidating || answered.isValidating || reviews.isValidating;
  const redirecting = useLoginRedirect(pageError, validating, `/student/courses/${courseId}`);

  // The page opens with the open checkpoint in view when it sits below the fold.
  const openRef = useRef<HTMLElement>(null);
  const scrolled = useRef(false);
  const loaded = Boolean(course.data && answered.data && reviews.data);
  useEffect(() => {
    if (!loaded || scrolled.current) return;
    scrolled.current = true;
    const element = openRef.current;
    if (element && element.getBoundingClientRect().bottom > window.innerHeight) {
      element.scrollIntoView({ block: "center" });
    }
  }, [loaded]);

  if (redirecting) return null;
  if (!course.data || !answered.data || !reviews.data) {
    return pageError ? (
      <StudentPage>
        <LoadFailed
          message={pageError.message}
          onRetry={() => { void course.mutate(); void answered.mutate(); void reviews.mutate(); }}
        />
      </StudentPage>
    ) : <CourseSkeleton />;
  }

  const info = course.data.course;
  const weeks = buildWeeks(course.data, answered.data, reviews.data.insights);
  const selectedWeek = weekFilter === "all" ? null : Number(weekFilter);
  const visible = weeks
    .filter((week) => selectedWeek === null || week.week === selectedWeek)
    .map((week) => ({
      ...week,
      checkpoints: week.checkpoints.filter((checkpoint) =>
        view === "all" || (view === "open" ? checkpoint.kind === "open" : checkpoint.kind === "answered")),
      review: view === "open" ? undefined : week.review,
    }))
    .filter((week) => week.checkpoints.length > 0 || week.review);
  const firstOpenId = weeks.flatMap((week) => week.checkpoints).find((checkpoint) => checkpoint.kind === "open")?.id;

  return (
    <StudentPage>
      <PageHeader
        back={{ href: "/student", label: "My courses" }}
        eyebrow={<span className="stu-eyebrow-course"><CourseDot color={info.color} />{info.code}</span>}
        title={info.name}
        meta={<span><CalendarDays size={15} aria-hidden />{info.term}</span>}
      />

      {weeks.length === 0 ? (
        <EmptyState
          icon={<CalendarDays size={22} />}
          title="No checkpoints yet"
          body="Checkpoints appear here, week by week, when your instructor opens one."
        />
      ) : (
        <>
          <div className="stu-filters">
            <label className="stu-select">
              <span className="sr-only">Filter by week</span>
              <select aria-label="Filter by week" value={weekFilter} onChange={(event) => setWeekFilter(event.target.value)}>
                <option value="all">All weeks</option>
                {weeks.map(({ week }) => <option value={week} key={week}>Week {week}</option>)}
              </select>
            </label>
            <Segmented
              label="Checkpoint view"
              value={view}
              onChange={setView}
              options={[
                { value: "all", label: "All" },
                { value: "open", label: "Open" },
                { value: "answered", label: "Answered" },
              ]}
            />
          </div>

          {visible.length === 0 ? (
            <EmptyState headingLevel={2} title={emptyTitle(view, selectedWeek)} body={emptyBody(view, selectedWeek)} />
          ) : (
            <ol className="stu-weeks">
              {visible.map((week) => {
                const hasOpen = week.checkpoints.some((checkpoint) => checkpoint.kind === "open");
                return (
                  <li key={week.week} className={`stu-week card ${hasOpen ? "is-open" : ""}`}>
                    <div className="stu-week-head">
                      <h2>Week {week.week}</h2>
                      {week.checkpoints.length > 1 && <span className="muted stu-small">{plural(week.checkpoints.length, "checkpoint")}</span>}
                    </div>
                    {week.checkpoints.map((checkpoint) => (
                      <CheckpointRow
                        key={checkpoint.id}
                        checkpoint={checkpoint}
                        courseId={courseId}
                        rowRef={checkpoint.id === firstOpenId ? openRef : undefined}
                      />
                    ))}
                    <ReviewRow week={weeks.find((item) => item.week === week.week)!} review={week.review} courseId={courseId} view={view} />
                  </li>
                );
              })}
            </ol>
          )}
          <p className="stu-footnote">
            <Info size={15} aria-hidden />
            Your personal review for a week appears here once your instructor creates it.
          </p>
        </>
      )}
    </StudentPage>
  );
}

function CheckpointRow({ checkpoint, courseId, rowRef }: {
  checkpoint: Checkpoint;
  courseId: string;
  rowRef?: React.Ref<HTMLElement>;
}) {
  const title = checkpoint.number ? `Checkpoint ${checkpoint.number}` : "Checkpoint";
  const details = `${plural(checkpoint.questionCount, "question")} · ${FORMAT_LABEL[checkpoint.format]} · ${DIFFICULTY_LABEL[checkpoint.difficulty]} difficulty`;
  if (checkpoint.kind === "open") {
    return (
      <section ref={rowRef} className="stu-row is-open" aria-label={title}>
        <div className="stu-row-text">
          <h3>{title} <StatusChip tone="live">Open</StatusChip></h3>
          <p className="muted">{details} · Opened {shortDate(checkpoint.openedAt)}</p>
        </div>
        <Link className="button primary stu-row-action" href={`/student/checkpoints/${checkpoint.shareToken}`}>
          <Play size={16} aria-hidden />
          Start
        </Link>
      </section>
    );
  }
  if (checkpoint.kind === "missed") {
    return (
      <section className="stu-row is-missed" aria-label={title}>
        <div className="stu-row-text">
          <h3>{title} <StatusChip tone="closed" icon={<Lock size={12} aria-hidden />}>Missed</StatusChip></h3>
          <p className="muted">Closed before you answered</p>
        </div>
      </section>
    );
  }
  return (
    <section className="stu-row" aria-label={title}>
      <div className="stu-row-text">
        <h3>{title} <StatusChip tone="success" icon={<CheckCircle2 size={12} aria-hidden />}>Answered {shortDate(checkpoint.answeredAt!)}</StatusChip></h3>
        <p className="muted">{details}</p>
      </div>
      <Link className="button secondary small" href={`/student/courses/${courseId}/answered/${checkpoint.id}`}>
        Your answers
      </Link>
    </section>
  );
}

// The week's personal review, or a note that it hasn't been created yet.
function ReviewRow({ week, review, courseId, view }: { week: Week; review?: InsightSummary; courseId: string; view: View }) {
  if (!review) {
    const answeredSome = week.checkpoints.some((checkpoint) => checkpoint.kind === "answered");
    const stillOpen = week.checkpoints.some((checkpoint) => checkpoint.kind === "open");
    if (view === "open" || !answeredSome || stillOpen) return null;
    return <p className="stu-review-pending muted">Review not created yet</p>;
  }
  if (review.status === "failed") {
    return (
      <div className="stu-review is-failed">
        <TriangleAlert size={16} aria-hidden />
        <p>Your review couldn&rsquo;t be created. Your instructor can try again.</p>
      </div>
    );
  }
  const findings = review.insight_count === 0
    ? "nothing to work on"
    : [
        review.gap_count ? plural(review.gap_count, "learning gap") : "",
        review.misconception_count ? plural(review.misconception_count, "misconception") : "",
      ].filter(Boolean).join(", ");
  return (
    <div className="stu-review">
      <div className="stu-review-text">
        <p>
          <AiDot /> <strong>Review ready</strong> · {findings}
        </p>
        <p className="muted stu-small">
          {review.status === "stale"
            ? <><RefreshCw size={13} aria-hidden /> Based on an earlier version of the checkpoint</>
            : <>Created {shortDate(review.generated_at)}</>}
        </p>
      </div>
      <Link className="button primary stu-row-action" href={`/student/courses/${courseId}/insights/${review.week}`}>
        Read review
      </Link>
    </div>
  );
}

// Every week with a checkpoint or a review, in increasing order. Checkpoints in a week run
// oldest first, numbered when there are several.
function buildWeeks(
  course: StudentCoursePageData,
  answered: StudentAnsweredCoursePageData,
  reviews: InsightSummary[],
): Week[] {
  const checkpoints: Checkpoint[] = [
    ...course.question_sets.map((set) => ({
      id: set.id,
      kind: set.state === "missed" ? "missed" as const : "open" as const,
      week: set.week,
      questionCount: set.question_count,
      difficulty: set.difficulty,
      format: set.format,
      openedAt: set.published_at ?? set.created_at,
      shareToken: set.share_token,
    })),
    ...answered.question_sets.map((set) => ({
      id: set.id,
      kind: "answered" as const,
      week: set.week,
      questionCount: set.question_count,
      difficulty: set.difficulty,
      format: set.format,
      openedAt: set.published_at ?? set.created_at,
      answeredAt: set.response_created_at,
    })),
  ];
  const numbers = new Set([...checkpoints.map((checkpoint) => checkpoint.week), ...reviews.map((review) => review.week)]);
  return [...numbers].sort((a, b) => a - b).map((week) => {
    const inWeek = checkpoints
      .filter((checkpoint) => checkpoint.week === week)
      .sort((a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime());
    return {
      week,
      checkpoints: inWeek.map((checkpoint, index) => ({ ...checkpoint, number: inWeek.length > 1 ? index + 1 : undefined })),
      review: reviews.find((review) => review.week === week),
    };
  });
}

function emptyTitle(view: View, week: number | null) {
  if (view === "open") return week === null ? "No open checkpoints" : `No open checkpoints in Week ${week}`;
  if (view === "answered") return week === null ? "Nothing answered yet" : `Nothing answered in Week ${week}`;
  return `Nothing in Week ${week}`;
}

function emptyBody(view: View, week: number | null) {
  if (view === "open") {
    return week === null
      ? "You've answered every open checkpoint in this course. New ones appear here when your instructor opens them."
      : "Choose All weeks to see open checkpoints in other weeks.";
  }
  if (view === "answered") {
    return week === null ? "Checkpoints you answer, and your personal reviews, appear here." : "You haven't answered a checkpoint in this week.";
  }
  return undefined;
}

function CourseSkeleton() {
  return (
    <StudentPage>
      <div className="stu-skeleton-head" role="status" aria-label="Loading course">
        <Skeleton width={90} height={14} />
        <Skeleton width="min(480px, 85%)" height={30} radius={8} />
        <Skeleton width={180} />
      </div>
      <SkeletonRows rows={4} label="Loading weeks" />
    </StudentPage>
  );
}
