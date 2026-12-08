"use client";

import Link from "next/link";
import useSWR from "swr";
import { useEffect, useRef } from "react";
import { Lock, QrCode } from "lucide-react";
import { api, formatDate, formatDateTime } from "@/lib/api";
import type { CheckpointResultsData, Course, InstructorInsightStatus, QuestionSetSummary } from "@/lib/types";
import { EmptyState, ErrorNotice, PageHeader, SkeletonBlock, SkeletonHeader, StatusChip } from "../ui";
import { CheckpointPicker, weekCheckpoints } from "./results/checkpoint-picker";
import { ConfidenceTable } from "./results/confidence-table";
import { QuestionCard } from "./results/question-card";
import { difficultyLabel } from "./questions/shared";
import { percent, plural, total } from "./results/shared";
import { WrapUpPanel } from "./results/wrap-up-panel";

function formatTime(value: string) {
  const time = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit" }).format(new Date(value));
  return new Date(value).toDateString() === new Date().toDateString() ? time : `${formatDate(value)}, ${time}`;
}

export function CheckpointResults({ courseId, setId }: { courseId: string; setId: string }) {
  const coursePath = `/api/instructor/courses/${courseId}`;
  const { data: course } = useSWR<Course>(coursePath, api);
  const { data, error, mutate } = useSWR<CheckpointResultsData>(
    `${coursePath}/question-sets/${setId}/results`,
    api,
    // Open checkpoints keep refreshing so new submissions appear without reloading.
    { refreshInterval: (latest) => (latest?.status === "published" ? 5000 : 0) },
  );
  const { data: sets } = useSWR<QuestionSetSummary[]>(`${coursePath}/question-sets`, api);
  const { data: statuses } = useSWR<InstructorInsightStatus[]>(`${coursePath}/insights/status`, api);
  const scrolled = useRef(false);
  const loaded = !!data;

  // Links from the insights page name a question, but it only exists once results load.
  useEffect(() => {
    if (!loaded || scrolled.current || !window.location.hash) return;
    scrolled.current = true;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [loaded]);

  const checkpointHref = `/instructor/courses/${courseId}/checkpoints/${setId}`;
  if (!data) {
    return (
      <section className="page rs-page">
        {error
          ? <ErrorNotice message={error.message} onRetry={() => void mutate()} />
          : (
            <div className="rs-loading">
              <SkeletonHeader label="Loading results" />
              <SkeletonBlock height={220} />
              <SkeletonBlock height={320} />
            </div>
          )}
      </section>
    );
  }

  const live = data.status === "published";
  const checkpoints = weekCheckpoints(sets, data.week);
  const current = checkpoints.find((set) => set.id === setId);
  const several = checkpoints.length > 1;
  const correctAnswers = total(data.confidence.right);
  const answers = correctAnswers + total(data.confidence.wrong);
  const openAction = (
    <Link className="button secondary" href={checkpointHref}>
      {live ? <><QrCode size={16} aria-hidden /> Share QR</> : "Open checkpoint"}
    </Link>
  );

  return (
    <section className="page rs-page">
      <PageHeader
        className="rs-header"
        back={{ href: `/instructor/courses/${courseId}/weeks/${data.week}`, label: `Week ${data.week}` }}
        eyebrow={course ? `${course.code} · Results` : "Results"}
        title={several && current ? `Week ${data.week} · ${current.label}` : `Week ${data.week} checkpoint`}
        meta={
          <>
            {live
              ? <StatusChip tone="live">Live</StatusChip>
              : <StatusChip tone="closed" icon={<Lock size={12} />}>Closed</StatusChip>}
            <span>{plural(data.question_count, "question")} · {difficultyLabel[data.difficulty]} difficulty</span>
            {data.published_at
              ? <span>Published {formatDateTime(data.published_at)}</span>
              : <span>Created {formatDateTime(data.created_at)}</span>}
            {!live && data.closed_at && <span>Closed {formatDateTime(data.closed_at)}</span>}
          </>
        }
        actions={openAction}
      />

      <CheckpointPicker courseId={courseId} checkpoints={checkpoints} current={setId} />

      <div className="card rs-numbers">
        <div className="rs-tiles">
          <div>
            <p>Submitted</p>
            <strong>{data.submitted_count} of {data.enrolled_count}</strong>
            <span>
              {data.last_submitted_at
                ? `Last submission ${formatTime(data.last_submitted_at)}`
                : live ? "Waiting for the first submission" : "No submissions"}
            </span>
          </div>
          <div>
            <p>Class average</p>
            <strong>
              {data.average_score === null ? "–" : `${data.average_score.toFixed(1)} of ${data.question_count}`}
            </strong>
            <span>questions correct per student</span>
          </div>
          <div>
            <p>Answers correct</p>
            <strong>{answers ? `${percent(correctAnswers, answers)}%` : "–"}</strong>
            <span>{answers ? `${correctAnswers} of ${answers} answers` : "No answers yet"}</span>
          </div>
        </div>
        {answers > 0 && <ConfidenceTable confidence={data.confidence} />}
      </div>

      {data.submitted_count === 0 ? (
        <EmptyState
          className="rs-empty"
          icon={live ? <span className="rs-live-dot" /> : <Lock size={20} />}
          title="No responses yet"
          body={live
            ? "Answers appear here as students submit. This page refreshes every 5 seconds."
            : "No students submitted this checkpoint before it closed."}
          action={openAction}
        />
      ) : (
        <>
          <nav className="rs-strip" aria-label="Percentage correct by question">
            {data.questions.map((question, index) => {
              const correct = percent(question.right_count, question.right_count + question.wrong_count);
              return (
                <a href={`#question-${index + 1}`} key={question.id}>
                  <span>Q{index + 1}</span>
                  <span className="rs-strip-bar" aria-hidden><span style={{ width: `${correct}%` }} /></span>
                  <strong>{correct}%</strong>
                  <span className="sr-only">correct</span>
                </a>
              );
            })}
          </nav>
          <div className="rs-questions">
            {data.questions.map((question, index) => (
              <QuestionCard key={question.id} question={question} number={index + 1} submitted={data.submitted_count} />
            ))}
          </div>
        </>
      )}

      {sets && statuses && (
        <WrapUpPanel
          courseId={courseId}
          week={data.week}
          anyLive={checkpoints.some((set) => set.status === "published")}
          insight={statuses.find((status) => status.week === data.week)}
        />
      )}
    </section>
  );
}
