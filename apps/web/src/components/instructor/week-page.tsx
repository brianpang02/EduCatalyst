"use client";

import Link from "next/link";
import { AlertCircle, AlertTriangle, Check, ChevronLeft, ChevronRight, Circle, Clock, FileText, LoaderCircle, Lock, Pencil, Plus, RefreshCw } from "lucide-react";
import type { DocumentRun } from "@/lib/types";
import { EmptyState, ErrorNotice, PageHeader, SkeletonHeader, SkeletonRows, StatusChip } from "../ui";
import { CheckpointCard } from "./course/checkpoint-card";
import { fileSize } from "@/lib/api";
import { byCreated, coursePath, formatRunAt, kindLabel, pendingSchedules, shortDate, useCourseData } from "./course/course-data";
import { insightsState, WeekInsightsSection } from "./course/week-insights-section";
import { documentProblem } from "./materials/document-status";

const MAX_WEEK = 52;

// A section's plain status word, always with an icon.
function SectionStatus({ tone, icon, children }: { tone: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className={`section-status tone-${tone}`}>
      {icon}
      {children}
    </span>
  );
}

function Section({ number, title, status, children }: { number: number; title: string; status: React.ReactNode; children: React.ReactNode }) {
  const id = `week-section-${number}`;
  return (
    <section className="week-section" aria-labelledby={id}>
      <header className="week-section-head">
        <span className="week-section-number" aria-hidden>{number}</span>
        <h2 id={id}>{title}</h2>
        {status}
      </header>
      {children}
    </section>
  );
}

function DocumentChip({ status, progress }: { status: DocumentRun["status"] | "queued" | "uploading"; progress?: number }) {
  switch (status) {
    case "extracted":
      return <StatusChip tone="success" icon={<Check size={12} />}>Ready</StatusChip>;
    case "processing":
      return <StatusChip tone="live" icon="spinner">Processing</StatusChip>;
    case "queued":
      return <StatusChip tone="neutral" icon={<Clock size={12} />}>Queued</StatusChip>;
    case "uploading":
      return <StatusChip tone="live" icon="spinner">Uploading {progress ?? 0}%</StatusChip>;
    case "needs_review":
      return <StatusChip tone="warning" icon={<AlertCircle size={12} />}>Needs review</StatusChip>;
    case "failed":
      return <StatusChip tone="danger" icon={<AlertTriangle size={12} />}>Failed</StatusChip>;
  }
}

// The week page reads top to bottom in the order things happen: lecture materials, then
// checkpoints, then insights. Each section says where it stands in one word.
export function WeekPage({ courseId, week }: { courseId: string; week: number }) {
  const data = useCourseData(courseId);
  const { course, documents, sets, insights, schedules, uploads } = data;
  const base = coursePath(courseId);
  const valid = Number.isInteger(week) && week >= 1 && week <= MAX_WEEK;

  if (!valid) {
    return (
      <section className="page">
        <EmptyState
          title="This week doesn't exist"
          body={`Weeks run from 1 to ${MAX_WEEK}.`}
          action={<Link className="button secondary" href={base}>Back to all weeks</Link>}
        />
      </section>
    );
  }
  const error = course.error || documents.error || sets.error || insights.error;
  if (error) {
    return (
      <section className="page">
        <ErrorNotice
          message={error.message}
          onRetry={() => {
            void course.mutate();
            void documents.mutate();
            void sets.mutate();
            void insights.mutate();
          }}
        />
      </section>
    );
  }
  if (!course.data || !documents.data || !sets.data || !insights.data) {
    return (
      <section className="page week-page">
        <SkeletonHeader label="Loading week" />
        <div className="home-gap" />
        <SkeletonRows rows={2} label="Loading lecture materials" />
        <div className="home-gap" />
        <SkeletonRows rows={2} label="Loading checkpoints" />
      </section>
    );
  }

  const weekDocs = documents.data.filter((doc) => doc.metadata.week === week).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const weekUploads = uploads.filter((item) => item.week === week && !weekDocs.some((doc) => doc.filename === item.file.name));
  const lectures = weekDocs.filter((doc) => doc.metadata.kind === "lecture").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const readyLecture = lectures.some((doc) => doc.status === "extracted");
  const reading = lectures.some((doc) => doc.status === "processing") || weekUploads.some((item) => item.kind === "lecture" && item.phase !== "failed");
  const weekSets = sets.data.filter((set) => set.week === week).sort(byCreated);
  const row = insights.data.find((item) => item.week === week);
  const state = insightsState(row, weekSets);
  const weekSchedules = pendingSchedules(schedules.data).filter((item) => item.week === week);
  const hasInsights = !!(row?.class_status || row?.insight_status || row?.status);

  const materialsStatus = readyLecture ? (
    <SectionStatus tone="success" icon={<Check size={14} />}>Done</SectionStatus>
  ) : reading ? (
    <SectionStatus tone="live" icon={<LoaderCircle size={14} className="animate-spin" />}>Reading</SectionStatus>
  ) : lectures.length ? (
    <SectionStatus tone="warning" icon={<AlertTriangle size={14} />}>Needs attention</SectionStatus>
  ) : (
    <SectionStatus tone="neutral" icon={<Circle size={12} />}>Not started</SectionStatus>
  );
  const checkpointStatus = weekSets.some((set) => set.status === "published") ? (
    <SectionStatus tone="live" icon={<span className="chip-dot" />}>Live</SectionStatus>
  ) : weekSets.some((set) => set.status === "draft") ? (
    <SectionStatus tone="draft" icon={<Pencil size={13} />}>Draft</SectionStatus>
  ) : weekSets.length ? (
    <SectionStatus tone="closed" icon={<Lock size={13} />}>Closed</SectionStatus>
  ) : (
    <SectionStatus tone="neutral" icon={<Circle size={12} />}>Not started</SectionStatus>
  );
  const insightStatus = {
    ready: <SectionStatus tone="success" icon={<Check size={14} />}>Done</SectionStatus>,
    stale: <SectionStatus tone="warning" icon={<RefreshCw size={13} />}>Out of date</SectionStatus>,
    failed: <SectionStatus tone="danger" icon={<AlertTriangle size={13} />}>Failed</SectionStatus>,
    writing: <SectionStatus tone="ai" icon={<span className="chip-spinner" />}>Creating</SectionStatus>,
    none: <SectionStatus tone="neutral" icon={<Circle size={12} />}>Not started</SectionStatus>,
    unavailable: <SectionStatus tone="neutral" icon={<Circle size={12} />}>Not started</SectionStatus>,
  }[state];

  return (
    <section className="page week-page">
      <PageHeader
        className={`course-header theme-${course.data.color}`}
        back={{ href: base, label: "All weeks" }}
        title={`Week ${week}`}
        meta={<span>{lectures.length ? lectures.map((doc) => doc.filename).join(" · ") : "No lecture uploaded yet"}</span>}
        actions={
          <nav className="week-nav" aria-label="Other weeks">
            {week > 1 && (
              <Link className="button small secondary" href={`${base}/weeks/${week - 1}`}>
                <ChevronLeft size={15} />
                Week {week - 1}
              </Link>
            )}
            {week < MAX_WEEK && (
              <Link className="button small secondary" href={`${base}/weeks/${week + 1}`}>
                Week {week + 1}
                <ChevronRight size={15} />
              </Link>
            )}
          </nav>
        }
      />

      <Section number={1} title="Lecture materials" status={materialsStatus}>
        {weekDocs.length || weekUploads.length ? (
          <ul className="week-files">
            {weekUploads.map((item) => (
              <li key={item.id}>
                <span className="week-file-icon" aria-hidden><FileText size={17} /></span>
                <div className="week-file-text">
                  <strong>{item.file.name}</strong>
                  <span>{kindLabel(item.kind)} · {fileSize(item.file.size)}</span>
                  {item.error && <span className="week-file-error" role="alert">{item.error}</span>}
                </div>
                <DocumentChip status={item.phase} progress={item.progress} />
              </li>
            ))}
            {weekDocs.map((doc) => (
              <li key={doc.id}>
                <span className="week-file-icon" aria-hidden><FileText size={17} /></span>
                <div className="week-file-text">
                  <strong>{doc.filename}</strong>
                  <span>
                    {doc.filename.split(".").pop()?.toUpperCase()} · {kindLabel(doc.metadata.kind)} · added {shortDate(doc.created_at)}
                    {doc.unit_count && doc.filename.toLowerCase().endsWith(".pdf") ? ` · ${doc.unit_count} ${doc.unit_count === 1 ? "page" : "pages"}` : ""}
                  </span>
                  {documentProblem(doc) && <span className={`week-file-error ${doc.status === "needs_review" ? "is-warning" : ""}`}>{documentProblem(doc)}</span>}
                </div>
                <DocumentChip status={doc.status} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="week-empty-line muted">No materials for Week {week} yet.</p>
        )}
        {weekDocs.some((doc) => doc.metadata.kind !== "lecture") && (
          <p className="week-hint muted">Only lecture files are used for drafting questions.</p>
        )}
        <Link className="week-add-link" href={`${base}/materials?week=${week}`}>
          <Plus size={15} />
          Add materials for Week {week}
        </Link>
      </Section>

      <Section number={2} title="Checkpoints" status={checkpointStatus}>
        {weekSchedules.map((item) => (
          <p key={item.id} className={`banner ${item.status === "failed" ? "banner-danger" : "banner-info"} week-schedule`}>
            {item.status === "failed" ? <AlertTriangle size={16} /> : <Clock size={16} />}
            <span>
              {item.status === "failed"
                ? `The scheduled draft failed: ${item.error ?? "unknown error"}`
                : item.status === "running"
                  ? "The scheduled draft is being made now."
                  : `A draft of ${item.count} questions is scheduled for ${formatRunAt(item.run_at)}.`}{" "}
              <Link href={`${base}/schedule`}>Manage schedule</Link>
            </span>
          </p>
        ))}
        {weekSets.length ? (
          <>
            <div className="checkpoint-list">
              {weekSets.map((set, index) => (
                <CheckpointCard
                  key={set.id}
                  courseId={courseId}
                  set={set}
                  number={index + 1}
                  hasInsights={hasInsights}
                  onChanged={() => Promise.all([sets.mutate(), insights.mutate()])}
                />
              ))}
            </div>
            <Link className="week-add-link" href={`${base}/weeks/${week}/new`}>
              <Plus size={15} />
              Draft another checkpoint
            </Link>
          </>
        ) : (
          <div className="card week-panel">
            <p>No checkpoint yet for Week {week}.</p>
            {!readyLecture && (
              <div className="banner banner-warning">
                <AlertTriangle size={16} />
                <span>
                  {reading ? "This week's lecture is still being read. " : "Upload and process this week's lecture first. "}
                  <Link href={`${base}/materials?week=${week}`}>Add materials for Week {week}</Link>
                </span>
              </div>
            )}
            <div>
              {readyLecture ? (
                <Link className="button primary" href={`${base}/weeks/${week}/new`}>
                  Draft questions
                </Link>
              ) : (
                <button className="button primary" disabled>
                  Draft questions
                </button>
              )}
            </div>
          </div>
        )}
      </Section>

      <Section number={3} title="Insights" status={insightStatus}>
        <WeekInsightsSection courseId={courseId} week={week} row={row} sets={weekSets} state={state} />
      </Section>
    </section>
  );
}
