"use client";

import { CheckCircle2, Eye, FileText, RotateCcw, Trash2, X } from "lucide-react";
import { fileSize, formatDate } from "@/lib/api";
import type { DocumentRun } from "@/lib/types";
import { Menu } from "../../ui/menu";
import type { UploadItem } from "../upload-queue";
import { documentProblem, MaterialStatusChip, readableError, typeLabel, unitLabel, usedForDrafting, type MaterialStatus } from "./document-status";

export type LibraryDocument = Omit<DocumentRun, "status"> & {
  status: MaterialStatus;
  upload?: UploadItem;
};

function rowNote(document: LibraryDocument) {
  if (document.upload?.error) return readableError(document.upload.error);
  return documentProblem(document);
}

// One file in the materials list. Uploads still in the browser show their progress, and a
// failed upload offers Retry and Dismiss. Saved files open their text or can be deleted.
export function MaterialRow({ document, onView, onDelete, onRetry, onDismiss }: {
  document: LibraryDocument;
  onView: () => void;
  onDelete: () => void;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const extension = document.filename.split(".").pop()?.toLowerCase();
  const note = rowNote(document);
  const meta = [fileSize(document.size_bytes), unitLabel(document.filename, document.unit_count)].filter(Boolean).join(" · ");
  const drafting = !document.upload && usedForDrafting(document as DocumentRun);

  return (
    <div className={`material-row ${note ? `is-${document.status === "needs_review" ? "warning" : "danger"}` : ""}`}>
      <span className={`file-icon file-${extension}`} aria-hidden>
        <FileText size={18} />
      </span>
      <div className="material-name">
        {document.upload ? (
          <strong>{document.filename}</strong>
        ) : (
          <button type="button" className="material-name-button" onClick={onView} title="View text">
            {document.filename}
          </button>
        )}
        <span className="material-meta">
          {meta}
          {drafting && (
            <span className="material-drafting">
              <CheckCircle2 size={13} aria-hidden />
              Used for drafting
            </span>
          )}
        </span>
        {note && (
          <p className="material-note" role={document.upload ? "alert" : undefined}>
            {note}
          </p>
        )}
      </div>
      <span className="material-facts">
        <span className="material-type">
          <span className="chip chip-neutral">{typeLabel(document.metadata.kind)}</span>
        </span>
        <span className="material-date">{formatDate(document.created_at)}</span>
        <span className="material-status">
          <MaterialStatusChip status={document.status} progress={document.upload?.progress} />
        </span>
      </span>
      <span className="material-actions">
        {document.upload ? (
          document.status === "failed" && (
            <>
              <button className="button ghost small" aria-label={`Retry ${document.filename}`} onClick={onRetry}>
                <RotateCcw size={15} aria-hidden />
                Retry
              </button>
              <button className="button ghost small" aria-label={`Dismiss ${document.filename}`} onClick={onDismiss}>
                <X size={15} aria-hidden />
                Dismiss
              </button>
            </>
          )
        ) : (
          <Menu
            label={`More for ${document.filename}`}
            items={[
              { label: "View text", icon: <Eye size={16} aria-hidden />, onSelect: onView },
              "separator",
              { label: "Delete", icon: <Trash2 size={16} aria-hidden />, danger: true, onSelect: onDelete },
            ]}
          />
        )}
      </span>
    </div>
  );
}
