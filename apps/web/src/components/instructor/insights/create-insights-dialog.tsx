"use client";

import { useState } from "react";
import { LoaderCircle, Lock } from "lucide-react";
import { api } from "@/lib/api";
import type { InstructorInsightStatus } from "@/lib/types";
import { Dialog, ErrorNotice, useToast } from "../../ui";
import { isGenerating } from "./helpers";

// Creating insights closes the week's open checkpoints, then writes the chosen reports.
export function CreateInsightsDialog({ courseId, week, insight, openCount, onClose, onStarted }: {
  courseId: string;
  week: number;
  insight: InstructorInsightStatus | undefined;
  // Live checkpoints this week, which creating insights will close.
  openCount: number;
  onClose: () => void;
  onStarted: () => void | Promise<unknown>;
}) {
  const toast = useToast();
  const classActive = isGenerating(insight?.class_status);
  const studentsActive = isGenerating(insight?.status);
  // A report that is already current stays unticked, so it is not redone by accident.
  const [generateClass, setGenerateClass] = useState(insight?.class_status !== "completed" && !classActive);
  const [generateStudents, setGenerateStudents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const wantClass = generateClass && !classActive;
  const wantStudents = generateStudents && !studentsActive;

  async function create() {
    setBusy(true);
    setError("");
    try {
      await api(`/api/instructor/courses/${courseId}/weeks/${week}/insights`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ class_report: wantClass, student_reports: wantStudents }),
      });
      toast(openCount > 0 ? `Week ${week} closed. Creating insights` : "Creating insights");
      await onStarted();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t create insights. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={openCount > 0 ? `Close Week ${week} and create insights?` : `Create insights for Week ${week}?`}
      onClose={onClose}
      busy={busy}
    >
      <div className="form-body ci-dialog">
        <div className={`banner ${openCount > 0 ? "banner-warning" : "banner-info"}`}>
          <Lock size={16} aria-hidden />
          <span>
            {openCount > 0
              ? `Closes the week's open checkpoints${openCount > 1 ? ` (${openCount})` : ""}. Students who haven't answered can no longer submit. Answers already submitted are kept.`
              : `Week ${week}'s checkpoints are already closed. Answers already submitted are kept.`}
          </span>
        </div>
        <fieldset className="ci-choices">
          <legend>What to create</legend>
          <label className={`ci-choice ${classActive ? "is-disabled" : ""}`}>
            <input
              type="checkbox"
              checked={wantClass}
              disabled={classActive || busy}
              onChange={(event) => setGenerateClass(event.target.checked)}
            />
            <span>
              <strong>Class report</strong>
              <span className="ci-choice-help">
                {classActive
                  ? "Being created now."
                  : `How the class did this week and what to cover next. Only instructors see it.${insight?.class_status ? " Replaces the current report." : ""}`}
              </span>
            </span>
          </label>
          <label className={`ci-choice ${studentsActive ? "is-disabled" : ""}`}>
            <input
              type="checkbox"
              checked={wantStudents}
              disabled={studentsActive || busy}
              onChange={(event) => setGenerateStudents(event.target.checked)}
            />
            <span>
              <strong>Personal reviews for students</strong>
              <span className="ci-choice-help">
                {studentsActive
                  ? "Being created now."
                  : `A personal review for each student who responded. Students see theirs on their course page when it's ready.${insight?.insight_status ? " Replaces the current reviews." : ""}`}
              </span>
            </span>
          </label>
        </fieldset>
        {error && <ErrorNotice message={error} />}
      </div>
      <div className="dialog-footer">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="button primary"
          disabled={busy || !(wantClass || wantStudents)}
          onClick={() => void create()}
        >
          {busy ? <LoaderCircle size={17} className="animate-spin" aria-hidden /> : <span className="ai-dot" aria-hidden />}
          {openCount > 0 ? "Close week and create insights" : "Create insights"}
        </button>
      </div>
    </Dialog>
  );
}
