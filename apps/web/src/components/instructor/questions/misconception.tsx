"use client";

import { useState } from "react";
import { ChevronDown, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { api } from "@/lib/api";
import type { OptionAnalysis } from "@/lib/types";
import { StatusChip, useToast } from "../../ui";
import { RichText } from "@/components/ui/rich-text";

export type MisconceptionReview = {
  url: string;
  disabled: boolean;
  onEdit: () => void;
  onChanged: () => void | Promise<unknown>;
};

// The misconception behind an option, folded to one line. Opening it shows why the option is
// wrong, any reason a student would pick or leave it, and (on drafts) Edit and Remove.
// Without review it's read-only, and removed or empty ones stay hidden.
export function Misconception({ row, review }: { row: OptionAnalysis; review?: MisconceptionReview }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const removed = row.review_status === "rejected";

  async function send(action: "reject" | "restore") {
    if (!review) return;
    setBusy(true);
    try {
      await api(review.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await review.onChanged();
      toast(action === "reject" ? "Misconception removed" : "Misconception restored");
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Couldn’t save this. Try again.", "danger");
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || !!review?.disabled;

  if (removed) {
    const whyWrong = row.why_wrong && <WhyWrong text={row.why_wrong} />;
    if (!review) return whyWrong || null;
    return (
      <>
        {whyWrong}
        <div className="mc mc-removed">
          <Trash2 size={14} aria-hidden />
          <span>Misconception removed. The option stays in the question.</span>
          <button type="button" className="button ghost small" disabled={disabled} onClick={() => void send("restore")}>
            <Undo2 size={14} aria-hidden /> Undo
          </button>
        </div>
      </>
    );
  }

  if (!row.statement) {
    if (!review) return row.why_wrong ? <WhyWrong text={row.why_wrong} /> : null;
    return (
      <>
        {row.why_wrong && <WhyWrong text={row.why_wrong} />}
        <div className="mc mc-empty">
          <span>Unable to identify misconception</span>
          <button type="button" className="button ghost small" disabled={disabled} onClick={review.onEdit}>
            <Plus size={14} aria-hidden /> Add
          </button>
        </div>
      </>
    );
  }

  const reasonLabel = row.applies_when === "left_out" ? "Why they’d leave this out" : "Why they’d pick this";
  return (
    <div className={`mc ${open ? "is-open" : ""}`}>
      <button type="button" className="mc-summary" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="mc-label">Misconception</span>
        <span className="mc-statement"><RichText text={row.statement} /></span>
        <ChevronDown size={16} className="mc-chevron" aria-hidden />
      </button>
      {open && (
        <div className="mc-body">
          <dl className="mc-rows">
            {row.why_wrong && (
              <>
                <dt>Why it’s wrong</dt>
                <dd><RichText text={row.why_wrong} /></dd>
              </>
            )}
            {row.reasoning && (
              <>
                <dt>{reasonLabel}</dt>
                <dd><RichText text={row.reasoning} /></dd>
              </>
            )}
          </dl>
          <div className="mc-footer">
            {row.review_status === "edited" ? (
              <StatusChip tone="neutral" icon={<Pencil size={12} />}>Edited by you</StatusChip>
            ) : (
              <StatusChip tone="ai">AI suggested</StatusChip>
            )}
            {review && (
              <span className="mc-actions">
                <button type="button" className="button ghost small" disabled={disabled} onClick={review.onEdit}>
                  <Pencil size={14} aria-hidden /> Edit
                </button>
                <button type="button" className="button ghost small mc-remove" disabled={disabled} onClick={() => void send("reject")}>
                  <Trash2 size={14} aria-hidden /> Remove
                </button>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function WhyWrong({ text }: { text: string }) {
  return (
    <p className="qc-reason">
      <strong>Why it’s wrong</strong> <RichText text={text} />
    </p>
  );
}
