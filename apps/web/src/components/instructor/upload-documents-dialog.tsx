"use client";

import { useRef, useState } from "react";
import { FileText, Info, Upload, UploadCloud, X } from "lucide-react";
import { fileSize } from "@/lib/api";
import type { Course } from "@/lib/types";
import { Dialog, ErrorNotice } from "../ui";
import { useUploadQueue } from "./upload-queue";
import { MATERIAL_TYPES } from "./materials/document-status";

const accepted = /\.(pdf|txt|md|markdown|png|jpe?g)$/i;
const WEEKS = Array.from({ length: 52 }, (_, index) => index + 1);

type Chosen = { file: File; kind: string; week: string };

// Why a file won't feed drafting, in the words of the drafting rule.
function draftingHint(kind: string, week: string) {
  if (kind !== "lecture") return `${MATERIAL_TYPES.find((type) => type.value === kind)?.label}s aren't used for drafting`;
  if (!week) return "Lectures without a week aren't used for drafting";
  return null;
}

// The type and week at the top apply to every file, and can be changed for one file below.
export function UploadDocumentsDialog({ course, onClose, week: initialWeek = null }: {
  course: Course;
  onClose: () => void;
  week?: number | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<Chosen[]>([]);
  const { items, enqueue } = useUploadQueue();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [defaults, setDefaults] = useState({ kind: "lecture", week: initialWeek ? String(initialWeek) : "" });

  function addFiles(list: FileList | File[]) {
    const selected = Array.from(list);
    const invalid = selected.filter((file) => !accepted.test(file.name) || file.size > 50 * 1024 * 1024);
    setError(invalid.length ? `${invalid.map((file) => file.name).join(", ")}: use PDF, TXT, Markdown, PNG or JPEG files up to 50 MiB.` : "");
    setFiles((current) => [
      ...current,
      ...selected
        .filter((file, index) =>
          !invalid.includes(file) &&
          selected.findIndex((entry) => entry.name === file.name) === index &&
          !current.some((item) => item.file.name === file.name))
        .map((file) => ({ file, ...defaults })),
    ]);
    if (input.current) input.current.value = "";
  }

  function change(index: number, change: Partial<Omit<Chosen, "file">>) {
    setFiles((current) => current.map((item, position) => (position === index ? { ...item, ...change } : item)));
  }

  function changeAll(change: Partial<Omit<Chosen, "file">>) {
    setDefaults((current) => ({ ...current, ...change }));
    setFiles((current) => current.map((item) => ({ ...item, ...change })));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!files.length) return;
    // Checked before anything is queued, so a clash never leaves half the files uploading.
    if (files.some(({ file }) => items.some((item) => item.courseId === course.id && item.file.name === file.name))) {
      setError("A selected file is already in the upload queue. Retry or dismiss it in the materials list first.");
      return;
    }
    try {
      for (const item of files) enqueue(course.id, [item.file], item.kind, item.week ? Number(item.week) : null);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't start the upload. Try again.");
    }
  }

  return (
    <Dialog title="Upload materials" eyebrow={course.code} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="form-body">
          {error && <ErrorNotice message={error} />}
          <div className="upload-defaults">
            <label className="field">
              Material type
              <select aria-label="Material type" value={defaults.kind} onChange={(event) => changeAll({ kind: event.target.value })}>
                {MATERIAL_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Teaching week
              <select aria-label="Teaching week" value={defaults.week} onChange={(event) => changeAll({ week: event.target.value })}>
                <option value="">No week</option>
                {WEEKS.map((week) => (
                  <option key={week} value={week}>Week {week}</option>
                ))}
              </select>
            </label>
          </div>
          <input
            ref={input}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.markdown,.png,.jpg,.jpeg"
            className="sr-only"
            aria-label="Choose documents"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
            }}
          />
          <button
            type="button"
            className={`dropzone ${dragging ? "dragging" : ""}`}
            onClick={() => input.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              addFiles(event.dataTransfer.files);
            }}
          >
            <span className="upload-icon">
              <UploadCloud size={28} strokeWidth={1.5} />
            </span>
            <strong>Drop files or browse</strong>
            <span>PDF, TXT, Markdown, PNG or JPEG · up to 50 MiB each</span>
          </button>
          {files.length > 0 && (
            <ul className="upload-choices" aria-live="polite">
              {files.map((item, index) => {
                const hint = draftingHint(item.kind, item.week);
                return (
                  <li className={`upload-choice ${hint ? "is-unused" : ""}`} key={item.file.name}>
                    <div className="upload-choice-top">
                      <FileText size={18} className="shrink-0 text-muted" aria-hidden />
                      <strong>{item.file.name}</strong>
                      <span className="muted">{fileSize(item.file.size)}</span>
                      <button
                        type="button"
                        className="icon-button small"
                        title="Remove file"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => setFiles((current) => current.filter((_, position) => position !== index))}
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <div className="upload-choice-fields">
                      <label className="field">
                        <span className="sr-only">Material type for {item.file.name}</span>
                        <select value={item.kind} onChange={(event) => change(index, { kind: event.target.value })}>
                          {MATERIAL_TYPES.map((type) => (
                            <option key={type.value} value={type.value}>{type.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span className="sr-only">Teaching week for {item.file.name}</span>
                        <select value={item.week} onChange={(event) => change(index, { week: event.target.value })}>
                          <option value="">No week</option>
                          {WEEKS.map((week) => (
                            <option key={week} value={week}>Week {week}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {hint && <p className="upload-choice-hint">{hint}</p>}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="banner banner-info">
            <Info size={17} aria-hidden />
            <span>Only lectures with a week are used to draft questions and personal reviews.</span>
          </div>
        </div>
        <div className="dialog-footer">
          <span className="footer-note">Uploads continue after this closes. Keep this browser tab open.</span>
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={files.length === 0}>
            <Upload size={17} />
            {files.length > 1 ? `Upload ${files.length} files` : "Upload"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
