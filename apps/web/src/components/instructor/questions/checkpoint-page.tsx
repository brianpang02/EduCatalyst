"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ChartColumn, Copy, Lock, Pencil, RotateCcw, SearchX, Trash2 } from "lucide-react";
import { api, formatDateTime } from "@/lib/api";
import type { Course, QuestionSetSummary } from "@/lib/types";
import { Dialog, EmptyState, ErrorNotice, Menu, PageHeader, SkeletonBlock, SkeletonHeader, StatusChip, useToast, type MenuItem } from "../../ui";
import { DraftReview } from "./draft-review";
import { ClosedPanel, LivePanel } from "./live-panel";
import { checkpointNumber, difficultyLabel, formatLabel, copyText, plural, setsUrl, studentLink, type CheckpointSet } from "./shared";

type Confirm = "close" | "reopen" | "delete" | null;

// One checkpoint, shown by its status: a draft to review, a live checkpoint to share, or a
// closed one with its summary.
export function CheckpointPage({ courseId, setId }: { courseId: string; setId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const base = setsUrl(courseId);
  const courseUrl = `/api/instructor/courses/${courseId}`;
  const { data: set, error, mutate: refreshSet } = useSWR<CheckpointSet>(`${base}/${setId}`, api);
  const { data: sets } = useSWR<QuestionSetSummary[]>(base, api);
  const { data: course } = useSWR<Course>(courseUrl, api);
  const [busy, setBusy] = useState("");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [deleteError, setDeleteError] = useState("");

  // Anything that changes a checkpoint can put the week's insights out of date.
  function refreshAround() {
    void mutate(base);
    void mutate(`${courseUrl}/insights/status`);
  }

  async function changeStatus(action: "publish" | "close" | "reopen", questionIds: string[] = []) {
    if (!set) return false;
    setBusy(action);
    try {
      const result = await api<CheckpointSet>(`${base}/${set.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_ids: questionIds }),
      });
      await refreshSet(result, { revalidate: false });
      refreshAround();
      toast(action === "publish" ? "Published" : action === "close" ? "Checkpoint closed" : "Checkpoint reopened");
      return true;
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Couldn’t update this checkpoint. Try again.", "danger");
      return false;
    } finally {
      setBusy("");
      setConfirm(null);
    }
  }

  async function deleteSet() {
    if (!set) return;
    setBusy("delete");
    setDeleteError("");
    try {
      await api(`${base}/${set.id}`, { method: "DELETE" });
      await mutate(base, (sets ?? []).filter((item) => item.id !== set.id), { revalidate: true });
      void mutate(`${courseUrl}/insights/status`);
      void mutate(`${courseUrl}/quiz-schedules`);
      toast(set.status === "draft" ? "Draft deleted" : "Checkpoint deleted");
      router.push(`/instructor/courses/${courseId}/weeks/${set.week}`);
      await mutate(`${base}/${set.id}`, undefined, { revalidate: false });
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : "Couldn’t delete this checkpoint. Try again.");
      setBusy("");
    }
  }

  if (error) {
    return (
      <section className="page">
        <EmptyState
          icon={<SearchX size={22} />}
          title="This checkpoint couldn’t be opened"
          body={error.message}
          action={<Link className="button primary" href={`/instructor/courses/${courseId}`}>Back to weeks</Link>}
        />
      </section>
    );
  }

  if (!set) {
    return (
      <section className="page">
        <SkeletonHeader label="Loading checkpoint" />
        <div style={{ marginTop: 24 }}><SkeletonBlock height={420} /></div>
      </section>
    );
  }

  const number = checkpointNumber(sets, set);
  const title = `Week ${set.week} · Checkpoint${number ? ` ${number}` : ""}`;
  const shareUrl = set.share_token ? studentLink(set.share_token) : "";
  const resultsHref = `/instructor/courses/${courseId}/checkpoints/${set.id}/results`;
  const shape = `${plural(set.questions.length, "question")} · ${difficultyLabel[set.difficulty]} · ${formatLabel[set.format]}`;
  const deleteItem: MenuItem = {
    label: set.status === "draft" ? "Delete draft" : "Delete checkpoint",
    icon: <Trash2 size={16} aria-hidden />,
    danger: true,
    disabled: !!busy,
    onSelect: () => {
      setDeleteError("");
      setConfirm("delete");
    },
  };
  const copyItem: MenuItem | null = shareUrl
    ? {
      label: "Copy link",
      icon: <Copy size={16} aria-hidden />,
      onSelect: () => {
        void copyText(shareUrl).then((copied) => copied ? toast("Link copied") : toast("Couldn’t copy the link. Use the Copy button by the link.", "danger"));
      },
    }
    : null;
  const menuItems: MenuItem[] = copyItem ? [copyItem, "separator", deleteItem] : [deleteItem];

  let chip: React.ReactNode;
  let meta: React.ReactNode;
  let actions: React.ReactNode;
  if (set.status === "draft") {
    chip = <StatusChip tone="draft" icon={<Pencil size={12} />}>Draft</StatusChip>;
    meta = <><span><span className="ai-dot" aria-hidden /> AI drafted {formatDateTime(set.created_at)}</span><span>{shape}</span></>;
    actions = <Menu items={menuItems} label="More actions" />;
  } else if (set.status === "published") {
    chip = <StatusChip tone="live">Live</StatusChip>;
    meta = <><span>{shape}</span><span>Published {formatDateTime(set.published_at ?? set.created_at)}</span></>;
    actions = (
      <>
        <button type="button" className="button secondary" disabled={!!busy} onClick={() => setConfirm("close")}>
          <Lock size={16} aria-hidden /> Close checkpoint
        </button>
        <Menu items={menuItems} label="More actions" />
      </>
    );
  } else {
    chip = <StatusChip tone="closed" icon={<Lock size={12} />}>Closed</StatusChip>;
    meta = <><span>{shape}</span>{set.closed_at && <span>Closed {formatDateTime(set.closed_at)}</span>}</>;
    actions = (
      <>
        <Link className="button secondary" href={resultsHref}>
          <ChartColumn size={16} aria-hidden /> See results
        </Link>
        <button type="button" className="button primary" disabled={!!busy} onClick={() => setConfirm("reopen")}>
          <RotateCcw size={16} aria-hidden /> Reopen checkpoint
        </button>
        <Menu items={[deleteItem]} label="More actions" />
      </>
    );
  }

  return (
    <section className={`page cp-page ${set.status === "draft" ? "is-draft" : ""}`}>
      <PageHeader
        back={{ href: `/instructor/courses/${courseId}/weeks/${set.week}`, label: `Week ${set.week}` }}
        title={<span className="cp-title">{title} {chip}</span>}
        meta={meta}
        actions={actions}
      />
      {set.status === "draft" && (
        <DraftReview
          key={set.id}
          set={set}
          base={base}
          busy={busy}
          onPublish={(ids) => changeStatus("publish", ids)}
          onRefresh={() => refreshSet()}
          onSaved={(saved) => refreshSet(saved, { revalidate: false }).then(() => undefined)}
        />
      )}
      {set.status === "published" && (
        <LivePanel set={set} courseId={courseId} courseCode={course?.code} title={title} shareUrl={shareUrl} resultsHref={resultsHref} />
      )}
      {set.status === "closed" && <ClosedPanel set={set} courseId={courseId} />}

      {confirm === "close" && (
        <Dialog title="Close this checkpoint?" onClose={() => setConfirm(null)} busy={!!busy}>
          <div className="form-body">
            <p>
              Students will no longer be able to open this link or submit
              responses. Existing responses are kept, and you can reopen this checkpoint later.
            </p>
          </div>
          <div className="dialog-footer">
            <button className="button secondary" disabled={!!busy} onClick={() => setConfirm(null)}>Cancel</button>
            <button className="button primary" disabled={!!busy} onClick={() => void changeStatus("close")}>
              {busy === "close" ? "Closing…" : "Close checkpoint"}
            </button>
          </div>
        </Dialog>
      )}
      {confirm === "reopen" && (
        <Dialog title="Reopen this checkpoint?" onClose={() => setConfirm(null)} busy={!!busy}>
          <div className="form-body">
            <p>
              Students can open the link and submit responses again. Saved responses are kept.
              If this week has insights, they will be marked out of date.
            </p>
          </div>
          <div className="dialog-footer">
            <button className="button secondary" disabled={!!busy} onClick={() => setConfirm(null)}>Cancel</button>
            <button className="button primary" disabled={!!busy} onClick={() => void changeStatus("reopen")}>
              {busy === "reopen" ? "Reopening…" : "Reopen checkpoint"}
            </button>
          </div>
        </Dialog>
      )}
      {confirm === "delete" && (
        <Dialog title="Delete this checkpoint?" onClose={() => setConfirm(null)} busy={!!busy}>
          <div className="form-body">
            <p>
              Permanently delete this Week {set.week} checkpoint of {set.questions.length} questions
              and all its saved responses? Its student link and QR code will stop working.
              This cannot be undone.
            </p>
            {deleteError && <ErrorNotice message={deleteError} />}
          </div>
          <div className="dialog-footer">
            <button className="button secondary" disabled={!!busy} onClick={() => setConfirm(null)} autoFocus data-autofocus>Cancel</button>
            <button className="button danger" disabled={!!busy} onClick={() => void deleteSet()}>
              <Trash2 size={16} aria-hidden /> {busy === "delete" ? "Deleting…" : "Delete checkpoint"}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
