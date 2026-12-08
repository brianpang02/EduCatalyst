"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, AlertTriangle, CalendarClock, Clock, FileText, QrCode, Settings, Trash2, Upload, Users } from "lucide-react";
import type { QuestionSetSummary } from "@/lib/types";
import { weekStatus, weeksToShow } from "@/lib/week-status";
import { EmptyState, ErrorNotice, Menu, PageHeader, Skeleton, SkeletonHeader, SkeletonRows, StatusChip, WeekStatusPhrase } from "../ui";
import {
  byCreated,
  coursePath,
  formatRunAt,
  pendingSchedules,
  plural,
  primaryActions,
  useCheckpointResults,
  useCourseData,
  weekActionHref,
} from "./course/course-data";
import { DeleteCourseDialog } from "./course/delete-course-dialog";

// The course home: the header, then one list of weeks in increasing order. Each week shows one
// status phrase and one next action (PLAN.md section 4). The live week stays in place, tinted.
export function CourseWeeks({ id }: { id: string }) {
  const data = useCourseData(id);
  const { course, documents, sets, insights, enrolments, schedules, history, uploads } = data;
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();
  const base = coursePath(id);

  if (course.error) {
    return (
      <section className="page">
        <ErrorNotice message={course.error.message} onRetry={() => void course.mutate()} />
      </section>
    );
  }
  if (!course.data) {
    return (
      <section className="page">
        <SkeletonHeader label="Loading course" />
        <div className="home-gap" />
        <SkeletonRows rows={5} label="Loading weeks" />
      </section>
    );
  }

  const c = course.data;
  const activeUploads = uploads.filter((item) => item.phase !== "failed");
  const scheduled = pendingSchedules(schedules.data).filter((item) => item.status === "scheduled").sort((a, b) => a.run_at.localeCompare(b.run_at));
  const listError = documents.error || sets.error || insights.error;
  const listLoading = !documents.data || !sets.data || !insights.data;
  const isNew = !!documents.data && !!sets.data && documents.data.length === 0 && sets.data.length === 0 && activeUploads.length === 0;

  return (
    <section className="page course-home">
      <PageHeader
        className={`course-header theme-${c.color}`}
        eyebrow={`${c.code} · ${c.term}`}
        title={c.name}
        meta={c.description ? <p className="course-header-description">{c.description}</p> : undefined}
        actions={
          <>
            <Link className="button primary" href={`${base}/materials?upload=1`}>
              <Upload size={17} />
              Upload materials
            </Link>
            <Menu
              label="More course actions"
              items={[
                { label: "Share enrolment QR", icon: <QrCode size={16} />, onSelect: () => router.push(`${base}/students`) },
                { label: "Schedule drafts", icon: <CalendarClock size={16} />, onSelect: () => router.push(`${base}/schedule`) },
                { label: "Course settings", icon: <Settings size={16} />, onSelect: () => router.push(`${base}/settings`) },
                "separator",
                {
                  label: activeUploads.length ? "Delete course (uploads running)" : "Delete course",
                  icon: <Trash2 size={16} />,
                  danger: true,
                  disabled: activeUploads.length > 0,
                  onSelect: () => setDeleting(true),
                },
              ]}
            />
          </>
        }
      />
      <div className="course-stats">
        <Link href={`${base}/students`}>
          <Users size={15} aria-hidden />
          {enrolments.data ? plural(enrolments.data.length, "student") : <Skeleton width={70} height={12} />}
        </Link>
        <Link href={`${base}/materials`}>
          <FileText size={15} aria-hidden />
          {plural(c.document_count, "material")}
        </Link>
        {c.review_count > 0 && (
          <Link href={`${base}/materials`} className="course-stats-warning">
            <AlertCircle size={15} aria-hidden />
            {c.review_count} need review
          </Link>
        )}
        {scheduled.length > 0 && (
          <Link href={`${base}/schedule`}>
            <Clock size={15} aria-hidden />
            {plural(scheduled.length, "scheduled draft")} (Week {scheduled[0].week}, {formatRunAt(scheduled[0].run_at)}
            {scheduled.length > 1 ? " next" : ""})
          </Link>
        )}
      </div>

      {isNew && <SetupCard courseId={id} enrolled={enrolments.data?.length ?? 0} />}

      <div className="weeks-heading">
        <h2>Weeks</h2>
        <span className="muted">A week appears once it has materials or a checkpoint</span>
      </div>
      {listError ? (
        <ErrorNotice
          message={listError.message}
          onRetry={() => {
            void documents.mutate();
            void sets.mutate();
            void insights.mutate();
          }}
        />
      ) : listLoading ? (
        <SkeletonRows rows={5} label="Loading weeks" />
      ) : (
        <WeeksList courseId={id} data={data} />
      )}
      {deleting && <DeleteCourseDialog course={c} onClose={() => setDeleting(false)} />}
    </section>
  );
}

function WeeksList({ courseId, data }: { courseId: string; data: ReturnType<typeof useCourseData> }) {
  const documents = data.documents.data ?? [];
  const sets = data.sets.data ?? [];
  const schedules = pendingSchedules(data.schedules.data);
  // A week whose first file is still uploading shows too, with "Reading lecture…".
  const uploading = data.uploads.filter((item) => item.phase !== "failed");
  const weeks = weeksToShow(documents, [...sets, ...schedules, ...uploading.flatMap((item) => (item.week ? [{ week: item.week }] : []))]);
  if (!weeks.length) return <EmptyState title="No weeks yet" />;
  return (
    <ol className="weeks-list">
      {weeks.map((week) => (
        <WeekRow key={week} courseId={courseId} week={week} data={data} />
      ))}
    </ol>
  );
}

function WeekRow({ courseId, week, data }: { courseId: string; week: number; data: ReturnType<typeof useCourseData> }) {
  const documents = data.documents.data ?? [];
  const sets = (data.sets.data ?? []).filter((set) => set.week === week).sort(byCreated);
  const live = sets.filter((set) => set.status === "published");
  const current = live[live.length - 1];
  // Only the live checkpoint needs its answer count, so only that one is fetched.
  const results = useCheckpointResults(courseId, current);
  const withCount: (QuestionSetSummary & { response_count?: number })[] = sets.map((set) =>
    set.id === current?.id && results.data ? { ...set, response_count: results.data.submitted_count } : set,
  );
  const uploading = data.uploads.some((item) => item.week === week && item.kind === "lecture" && item.phase !== "failed");
  const status = weekStatus({
    week,
    documents,
    sets: withCount,
    insight: data.insights.data?.find((row) => row.week === week),
    enrolledCount: results.data?.enrolled_count ?? data.enrolments.data?.length,
    percentCorrect: data.history.data?.find((row) => row.week === week)?.percent_correct,
    uploading,
  });
  const lectures = documents.filter((doc) => doc.metadata.week === week && doc.metadata.kind === "lecture").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const weekSchedules = pendingSchedules(data.schedules.data).filter((item) => item.week === week);
  const href = `${coursePath(courseId)}/weeks/${week}`;
  const isLive = status.key === "live";

  return (
    <li className={`week-row ${isLive ? "is-live" : ""} ${status.key === "empty" ? "is-empty" : ""}`}>
      <div className="week-row-main">
        <div className="week-row-title">
          <Link href={href} className="week-row-link">
            Week {week}
          </Link>
          {isLive && <StatusChip tone="live">Live</StatusChip>}
        </div>
        <p className="week-row-files">{lectures.length ? lectures.map((doc) => doc.filename).join(" · ") : "No lecture uploaded"}</p>
        {status.checkpoints.length > 1 && (
          <div className="week-row-checkpoints">
            <strong>{status.checkpoints.length} checkpoints</strong>
            <ul>
              {status.checkpoints.map((checkpoint) => (
                <li key={checkpoint.id}>
                  {checkpoint.label} · {checkpoint.statusLabel}
                </li>
              ))}
            </ul>
          </div>
        )}
        {weekSchedules.map((item) => (
          <p key={item.id} className={`week-row-schedule ${item.status === "failed" ? "is-failed" : ""}`}>
            {item.status === "failed" ? <AlertTriangle size={13} aria-hidden /> : <Clock size={13} aria-hidden />}
            {item.status === "failed"
              ? `Scheduled draft failed: ${item.error ?? "unknown error"}`
              : item.status === "running"
                ? "Scheduled draft is being made"
                : `Draft scheduled ${formatRunAt(item.run_at)}`}
          </p>
        ))}
      </div>
      <div className="week-row-status">
        <WeekStatusPhrase status={status} />
      </div>
      <div className="week-row-action">
        {status.action && (
          <Link
            className={`button small ${primaryActions.includes(status.action.kind) ? "primary" : "secondary"}`}
            href={weekActionHref(courseId, week, status.action)}
            aria-label={`${status.action.label}, Week ${week}`}
          >
            {status.action.label}
          </Link>
        )}
      </div>
    </li>
  );
}

// A brand-new course: the three things to do first, each with one button.
function SetupCard({ courseId, enrolled }: { courseId: string; enrolled: number }) {
  const base = coursePath(courseId);
  return (
    <section className="card setup-card" aria-labelledby="setup-title">
      <h2 id="setup-title">Set up your first week</h2>
      <p className="muted">Start with the slides and EduCatalyst does the drafting.</p>
      <ol className="setup-steps">
        <li>
          <span className="setup-number" aria-hidden>1</span>
          <div>
            <strong>Upload Week 1 lecture</strong>
            <span>PDF, text or images, up to 50 MB</span>
          </div>
          <Link className="button small primary" href={`${base}/materials?week=1`}>
            <Upload size={15} />
            Upload
          </Link>
        </li>
        <li className="is-waiting">
          <span className="setup-number" aria-hidden>2</span>
          <div>
            <strong>Draft questions with misconceptions</strong>
            <span>Available once a Week 1 lecture is ready</span>
          </div>
          <button className="button small secondary" disabled>
            Draft
          </button>
        </li>
        <li>
          <span className="setup-number" aria-hidden>3</span>
          <div>
            <strong>Share the course QR so students can join</strong>
            <span>{enrolled ? `${plural(enrolled, "student")} joined so far` : "You can do this any time"}</span>
          </div>
          <Link className="button small secondary" href={`${base}/students`}>
            <QrCode size={15} />
            Share QR
          </Link>
        </li>
      </ol>
    </section>
  );
}
