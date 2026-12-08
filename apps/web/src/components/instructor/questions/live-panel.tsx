"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { QRCodeSVG } from "qrcode.react";
import { ArrowRight, ChevronDown, Lock, Maximize, X } from "lucide-react";
import { api, formatDateTime } from "@/lib/api";
import type { CheckpointResultsData } from "@/lib/types";
import { Logo, QrPanel, StatusChip } from "../../ui";
import { QuestionCard } from "./question-card";
import { plural, type CheckpointSet } from "./shared";

function useResults(courseId: string, set: CheckpointSet, live: boolean) {
  // Live counts refresh every 10 seconds, the same pace the plan sets for the share page.
  return useSWR<CheckpointResultsData>(
    `/api/instructor/courses/${courseId}/question-sets/${set.id}/results`,
    api,
    { refreshInterval: live ? 10000 : 0 },
  );
}

function timeAgo(value: string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return formatDateTime(value);
}

// Sharing a live checkpoint: the QR and link, a full-screen view for the projector, and how many
// students have answered so far.
export function LivePanel({ set, courseId, courseCode, title, shareUrl, resultsHref }: {
  set: CheckpointSet;
  courseId: string;
  courseCode?: string;
  title: string;
  shareUrl: string;
  resultsHref: string;
}) {
  const { data: results } = useResults(courseId, set, true);
  const [presenting, setPresenting] = useState(false);
  const submitted = results?.submitted_count ?? set.response_count;
  const enrolled = results?.enrolled_count;

  return (
    <>
      <div className="lp-layout">
        <div className="card lp-share">
          <h2 className="lp-share-title">Share with your class</h2>
          {shareUrl && (
            <QrPanel
              url={shareUrl}
              size={240}
              qrTitle="Student checkpoint QR code"
              linkLabel="Student link"
              openLabel="Open student page"
              note={`Scan to open the approved questions. Only students enrolled in ${courseCode ?? "this course"} can answer.`}
            >
              <button type="button" className="button primary" onClick={() => setPresenting(true)}>
                <Maximize size={16} aria-hidden /> Present full screen
              </button>
            </QrPanel>
          )}
        </div>
        <div className="lp-side">
          <div className="card lp-count">
            <div className="lp-card-head">
              <h2 className="lp-label">Answers</h2>
              <StatusChip tone="live" icon="dot">Updates every few seconds</StatusChip>
            </div>
            <p className="lp-big" aria-live="polite">
              <strong>{submitted}</strong>
              <span>{enrolled !== undefined ? `of ${enrolled} answered` : plural(submitted, "answer")}</span>
            </p>
            {enrolled !== undefined && enrolled > 0 && (
              <div className="lp-meter" aria-hidden><span style={{ width: `${Math.min(100, (submitted / enrolled) * 100)}%` }} /></div>
            )}
            <div className="lp-count-foot muted">
              <span>{results?.last_submitted_at ? `Last answer ${timeAgo(results.last_submitted_at)}` : "No answers yet"}</span>
              {enrolled !== undefined && enrolled > submitted && <span>{enrolled - submitted} still to answer</span>}
            </div>
          </div>
          {results && results.submitted_count > 0 && (
            <div className="card lp-early">
              <div className="lp-card-head">
                <h2>Early look · % correct</h2>
                <span className="muted">Full breakdown in results</span>
              </div>
              <ol>
                {results.questions.map((question, index) => {
                  const answered = question.right_count + question.wrong_count;
                  const percent = answered ? Math.round((question.right_count / answered) * 100) : null;
                  return (
                    <li key={question.id}>
                      <span className="lp-q">Q{index + 1}</span>
                      <span className="lp-concept">{question.concept}</span>
                      <span className="lp-bar" aria-hidden><span style={{ width: `${percent ?? 0}%` }} /></span>
                      <span className="lp-pct">{percent === null ? "–" : `${percent}%`}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
          <Link className="button primary lp-results" href={resultsHref}>
            See results <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </div>
      <QuestionsInSet set={set} />
      {presenting && (
        <PresentView
          url={shareUrl}
          title={title}
          courseCode={courseCode}
          count={enrolled !== undefined ? `${submitted} of ${enrolled} answered` : plural(submitted, "answer")}
          onClose={() => setPresenting(false)}
        />
      )}
    </>
  );
}

export function ClosedPanel({ set, courseId }: { set: CheckpointSet; courseId: string }) {
  const { data: results } = useResults(courseId, set, false);
  return (
    <>
      <div className="card lp-closed">
        <span className="lp-closed-icon" aria-hidden><Lock size={20} /></span>
        <div>
          <p>The student link is closed. Saved responses are retained.</p>
          <p className="muted">
            {results ? `${results.submitted_count} of ${results.enrolled_count} submitted` : plural(set.response_count, "response")}
          </p>
          <p className="field-hint">Reopening lets students answer again and marks this week’s insights out of date.</p>
        </div>
      </div>
      <QuestionsInSet set={set} />
    </>
  );
}

// The published questions, read only, folded away so the share view stays the focus.
function QuestionsInSet({ set }: { set: CheckpointSet }) {
  return (
    <details className="lp-questions">
      <summary>
        <ChevronDown size={16} aria-hidden /> Questions in this checkpoint ({set.questions.length})
      </summary>
      {set.source_count > set.sources.length && (
        <p className="field-hint">
          This draft uses {set.sources.length} excerpts sampled across {set.source_count} lecture chunks. Check topic
          coverage before publishing.
        </p>
      )}
      <div className="lp-question-list">
        {set.questions.map((question, index) => (
          <QuestionCard key={question.id} question={question} number={index + 1} rows={set.analysis[question.id]} />
        ))}
      </div>
    </details>
  );
}

// The QR full screen for the projector. Escape or Exit closes it.
function PresentView({ url, title, courseCode, count, onClose }: {
  url: string;
  title: string;
  courseCode?: string;
  count: string;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const exit = useRef<HTMLButtonElement>(null);
  // Held in a ref so the live count refreshing the parent doesn't leave and re-enter full screen.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const element = root.current;
    // Focus returns to "Present full screen" afterwards.
    const previous = document.activeElement as HTMLElement | null;
    element?.focus();
    element?.requestFullscreen?.().catch(() => {});
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close.current();
      // Exit is the only control, so Tab stays on it while presenting.
      if (event.key === "Tab") {
        event.preventDefault();
        exit.current?.focus();
      }
    }
    function onFullscreen() {
      if (!document.fullscreenElement) close.current();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFullscreen);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      previous?.focus();
    };
  }, []);

  const shortLink = url.replace(/^https?:\/\//, "");
  return (
    <div className="present" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Present checkpoint QR code">
      <div className="present-top">
        <Logo size={36} />
        <button ref={exit} type="button" className="button secondary small" onClick={onClose}>
          <X size={15} aria-hidden /> Exit
        </button>
      </div>
      <div className="present-body">
        <div className="present-qr">
          <QRCodeSVG value={url} size={480} marginSize={2} level="M" title="Student checkpoint QR code" />
        </div>
        <div className="present-text">
          {courseCode && <p className="eyebrow">{courseCode}</p>}
          <h2>{title}</h2>
          <p className="present-scan">Scan with your phone camera to answer.</p>
          <p className="present-link">{shortLink}</p>
          <p className="present-count"><span className="chip-dot" aria-hidden /> {count}</p>
        </div>
      </div>
    </div>
  );
}
