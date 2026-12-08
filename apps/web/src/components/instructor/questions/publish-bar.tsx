"use client";

import { Check, LoaderCircle, Smartphone } from "lucide-react";
import type { Question } from "@/lib/types";
import { plural } from "./shared";

// Stays at the bottom of the review. It says before publishing that left-out questions are
// deleted, because publishing sends only the included ids and the server removes the rest.
export function PublishBar({ questions, excluded, editing, busy, onPreview, onPublish }: {
  questions: Question[];
  excluded: string[];
  editing: boolean;
  busy: string;
  onPreview: () => void;
  onPublish: () => void;
}) {
  const leftOut = questions.flatMap((question, index) => (excluded.includes(question.id) ? [`Q${index + 1}`] : []));
  const count = questions.length - leftOut.length;
  let note: React.ReactNode;
  if (editing) note = "Save or cancel your edit first.";
  else if (count === 0) note = "Include at least one question to publish.";
  else if (leftOut.length) {
    note = (
      <>
        <strong>{joinList(leftOut)} {leftOut.length === 1 ? "is" : "are"} left out</strong> and will be removed when you publish.
      </>
    );
  } else note = "Students see every question once you publish.";

  return (
    <div className="publish-bar" role="region" aria-label="Publish">
      <div className="publish-bar-inner">
        <span className="publish-bar-count">
          <Check size={14} strokeWidth={3} aria-hidden /> {count} of {plural(questions.length, "question")} included
        </span>
        <span className="publish-bar-note">{note}</span>
        <div className="publish-bar-actions">
          <button type="button" className="button secondary" aria-label="Preview as student" disabled={count === 0 || editing} onClick={onPreview}>
            <Smartphone size={16} aria-hidden /> <span className="publish-bar-preview">Preview as student</span>
          </button>
          <button
            type="button"
            className="button primary"
            disabled={!!busy || count === 0 || editing}
            title={editing ? "Save or cancel your edit first" : undefined}
            onClick={onPublish}
          >
            {busy === "publish" ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <Check size={16} aria-hidden />}
            Publish {plural(count, "question")}
          </button>
        </div>
      </div>
    </div>
  );
}

function joinList(items: string[]) {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
