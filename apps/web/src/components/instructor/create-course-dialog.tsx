"use client";

import { useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { Course } from "@/lib/types";
import { Dialog, ErrorNotice } from "../ui";
import { CourseFields, readCourseFields } from "./course/course-fields";

export function CreateCourseDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (course: Course) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const course = await api<Course>("/api/instructor/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(readCourseFields(event.currentTarget)),
      });
      onCreated(course);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t create the course. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Create a course" onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="form-body">
          {error && <ErrorNotice message={error} />}
          <CourseFields autoFocus />
        </fieldset>
        <div className="dialog-footer">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? <LoaderCircle size={17} className="animate-spin" /> : <Plus size={17} />}
            {busy ? "Creating course…" : "Create course"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
