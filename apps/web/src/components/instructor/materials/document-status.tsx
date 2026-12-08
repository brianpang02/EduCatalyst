import { CheckCircle2, CircleAlert, Clock3, XCircle } from "lucide-react";
import type { DocumentRun } from "@/lib/types";
import { StatusChip } from "../../ui/status-chip";

export type MaterialStatus = DocumentRun["status"] | "queued" | "uploading";

export const MATERIAL_TYPES = [
  { value: "lecture", label: "Lecture" },
  { value: "tutorial", label: "Tutorial" },
  { value: "reading", label: "Reading" },
  { value: "syllabus", label: "Syllabus" },
  { value: "rubric", label: "Rubric" },
  { value: "other", label: "Other" },
] as const;

export function typeLabel(kind: string) {
  return MATERIAL_TYPES.find((type) => type.value === kind)?.label ?? kind;
}

// Drafting and personal reviews only read ready lecture files that have a week.
export function usedForDrafting(document: Pick<DocumentRun, "status" | "metadata">) {
  return document.status === "extracted" && document.metadata.kind === "lecture" && document.metadata.week !== null;
}

export function MaterialStatusChip({ status, progress }: { status: MaterialStatus; progress?: number }) {
  switch (status) {
    case "extracted":
      return <StatusChip tone="success" icon={<CheckCircle2 size={14} aria-hidden />}>Ready</StatusChip>;
    case "needs_review":
      return <StatusChip tone="warning" icon={<CircleAlert size={14} aria-hidden />}>Needs review</StatusChip>;
    case "failed":
      return <StatusChip tone="danger" icon={<XCircle size={14} aria-hidden />}>Failed</StatusChip>;
    case "queued":
      return <StatusChip tone="neutral" icon={<Clock3 size={14} aria-hidden />}>Queued</StatusChip>;
    case "uploading":
      return <StatusChip tone="live" icon="spinner">Uploading {progress ?? 0}%</StatusChip>;
    default:
      return <StatusChip tone="live" icon="spinner">Reading file</StatusChip>;
  }
}

// "22 pages" for a PDF, "1 image" for a picture, "3 sections" for a text file.
export function unitLabel(filename: string, count: number | null | undefined) {
  if (!count) return null;
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  const noun = extension === "pdf" ? "page" : ["png", "jpg", "jpeg"].includes(extension) ? "image" : "section";
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

// The stored error can start with a Python exception name, which means nothing to an instructor.
export function readableError(error: string | null) {
  return error?.replace(/^[A-Za-z]+Error:\s*/, "") ?? null;
}

// What went wrong with a saved file, for the materials list and the week page.
export function documentProblem(document: { status: string; error: string | null }) {
  if (document.status === "failed") return readableError(document.error) || "This file could not be processed. Upload it again to retry.";
  if (document.status === "needs_review") return readableError(document.error) || "No readable text was found, so this file can't be used for drafting.";
  return null;
}
