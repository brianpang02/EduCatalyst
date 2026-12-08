"use client";

import { useState } from "react";
import Link from "next/link";
import { useSWRConfig } from "swr";
import { ChartColumn, Lock, LoaderCircle, Pencil, QrCode, RotateCcw, Trash2 } from "lucide-react";
import { api, formatDateTime } from "@/lib/api";
import type { QuestionSetSummary } from "@/lib/types";
import { Dialog, ErrorNotice, Menu, StatusChip, useToast } from "../../ui";
import { courseBase, coursePath, difficultyLabel, formatLabel, plural, shortDate, timeAgo, useCheckpointResults } from "./course-data";

type Confirm = "close" | "reopen" | "delete" | null;

// One checkpoint on the week page: a draft to review, a live one to share or close, or a closed
// one to read or reopen. Every change asks first, as it does today, and confirms with a toast.
export function CheckpointCard({ courseId, set, number, hasInsights, onChanged }: {
  courseId: string;
  set: QuestionSetSummary;
  number: number;
  // Reopening marks the week's insights out of date, so the confirmation says so when they exist.
  hasInsights: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const results = useCheckpointResults(courseId, set);
  const { mutate } = useSWRConfig();
  const toast = useToast();
  const base = `${courseBase(courseId)}/question-sets/${set.id}`;
  const page = `${coursePath(courseId)}/checkpoints/${set.id}`;
  const label = `Checkpoint ${number}`;
  const answered = results.data?.submitted_count;
  const enrolled = results.data?.enrolled_count;

  async function run(action: Exclude<Confirm, null>) {
    setBusy(true);
    setError("");
    try {
      if (action === "delete") {
        await api(base, { method: "DELETE" });
        await mutate(base, undefined, { revalidate: false });
        void mutate(`${courseBase(courseId)}/quiz-schedules`);
      } else {
        await api(`${base}/${action}`, { method: "POST" });
        void mutate(base);
        void results.mutate();
      }
      await onChanged();
      setConfirm(null);
      toast(action === "close" ? `${label} closed` : action === "reopen" ? `${label} reopened` : `${label} deleted`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t update this checkpoint. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function open(next: Confirm) {
    setError("");
    setConfirm(next);
  }

  const chip =
    set.status === "draft" ? (
      <StatusChip tone="draft" icon={<Pencil size={12} />}>Draft</StatusChip>
    ) : set.status === "published" ? (
      <StatusChip tone="live">Live</StatusChip>
    ) : (
      <StatusChip tone="closed" icon={<Lock size={12} />}>Closed</StatusChip>
    );
  const counts = answered === undefined ? "" : enrolled ? ` · ${answered} of ${enrolled} answered` : ` · ${answered} answered`;
  const more = (
    <Menu
      label={`More actions for ${label}`}
      items={[{ label: "Delete checkpoint", icon: <Trash2 size={16} />, danger: true, onSelect: () => open("delete") }]}
    />
  );

  return (
    <article className={`checkpoint-card card ${set.status === "published" ? "is-live" : ""}`} aria-label={label}>
      <div className="checkpoint-card-head">
        <h3>{label}</h3>
        {chip}
        {set.status === "draft" && <StatusChip tone="ai">AI drafted</StatusChip>}
        <span className="checkpoint-card-meta">
          {plural(set.question_count, "question")} · {difficultyLabel[set.difficulty]} · {formatLabel[set.format]}
        </span>
      </div>

      {set.status === "draft" ? (
        <>
          <p className="checkpoint-card-line">
            <strong>Draft · {plural(set.question_count, "question")} · drafted {shortDate(set.created_at)}</strong>
          </p>
          <p className="muted">Students can&apos;t see it until you publish.</p>
          <div className="checkpoint-card-actions">
            <Link className="button small primary" href={page}>
              Review draft
            </Link>
            <span className="checkpoint-card-spacer" />
            {more}
          </div>
        </>
      ) : (
        <>
          <p className="checkpoint-card-line">
            <strong>
              {set.status === "published" ? "Live" : "Closed"}
              {counts}
            </strong>
            {set.status === "published" && results.data?.last_submitted_at && (
              <span className="muted">Last submission {timeAgo(results.data.last_submitted_at)}</span>
            )}
            {set.status === "published" && set.published_at && <span className="muted">Published {formatDateTime(set.published_at)}</span>}
            {set.status === "closed" && set.closed_at && <span className="muted">Closed {formatDateTime(set.closed_at)}</span>}
          </p>
          {results.error && <p className="checkpoint-card-error">Couldn&apos;t load the answer count.</p>}
          {set.status === "published" && answered !== undefined && !!enrolled && (
            <div
              className="checkpoint-progress"
              role="progressbar"
              aria-label="Students who answered"
              aria-valuemin={0}
              aria-valuemax={enrolled}
              aria-valuenow={answered}
            >
              <span style={{ width: `${Math.min(100, (answered / enrolled) * 100)}%` }} />
            </div>
          )}
          <div className="checkpoint-card-actions">
            {set.status === "published" && (
              <Link className="button small primary" href={page}>
                <QrCode size={15} />
                Share QR
              </Link>
            )}
            <Link className="button small secondary" href={`${page}/results`}>
              <ChartColumn size={15} />
              See results
            </Link>
            {set.status === "closed" && (
              <button className="button small secondary" onClick={() => open("reopen")}>
                <RotateCcw size={15} />
                Reopen
              </button>
            )}
            <span className="checkpoint-card-spacer" />
            {set.status === "published" && (
              <button className="button small secondary" onClick={() => open("close")}>
                <Lock size={15} />
                Close checkpoint
              </button>
            )}
            {more}
          </div>
        </>
      )}

      {confirm && (
        <Dialog
          title={confirm === "close" ? `Close ${label}?` : confirm === "reopen" ? `Reopen ${label}?` : "Delete this checkpoint?"}
          onClose={() => setConfirm(null)}
          busy={busy}
        >
          <div className="form-body">
            <p>
              {confirm === "close" &&
                "Students will no longer be able to open this link or submit responses. Existing responses are kept, and you can reopen this checkpoint later."}
              {confirm === "reopen" &&
                `Students can open the link and submit responses again.${hasInsights ? ` This week's insights will be marked out of date, and you can recreate them afterwards.` : ""}`}
              {confirm === "delete" &&
                `Permanently delete this Week ${set.week} checkpoint of ${set.question_count} questions and all its saved responses? Its student link and QR code will stop working. This cannot be undone.`}
            </p>
            {error && <ErrorNotice message={error} />}
          </div>
          <div className="dialog-footer">
            <button className="button secondary" disabled={busy} onClick={() => setConfirm(null)} autoFocus data-autofocus>
              Cancel
            </button>
            <button className={`button ${confirm === "delete" ? "danger" : "primary"}`} disabled={busy} onClick={() => void run(confirm)}>
              {busy && <LoaderCircle size={17} className="animate-spin" />}
              {confirm === "close" ? "Close checkpoint" : confirm === "reopen" ? "Reopen checkpoint" : busy ? "Deleting…" : "Delete checkpoint"}
            </button>
          </div>
        </Dialog>
      )}
    </article>
  );
}
