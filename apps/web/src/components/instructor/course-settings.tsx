"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Info, LoaderCircle, Pencil, Trash2 } from "lucide-react";
import { api, formatDate } from "@/lib/api";
import type { Course, QuestionSetSummary } from "@/lib/types";
import { ErrorNotice, PageHeader, SkeletonHeader, SkeletonText, useToast } from "../ui";
import { courseBase, plural } from "./course/course-data";
import { COLOURS, CourseFields, readCourseFields } from "./course/course-fields";
import { DeleteCourseDialog } from "./course/delete-course-dialog";
import { useUploadQueue } from "./upload-queue";

// Course details, editable, and the danger zone for deleting the course.
export function CourseSettings({ id }: { id: string }) {
  const base = courseBase(id);
  const { data: course, error, mutate: refresh } = useSWR<Course>(base, api);
  const { data: sets } = useSWR<QuestionSetSummary[]>(course ? `${base}/question-sets` : null, api);
  const { mutate } = useSWRConfig();
  const { items } = useUploadQueue();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const uploadsRunning = items.filter((item) => item.courseId === id && item.phase !== "failed").length;

  if (error) {
    return (
      <section className="page">
        <ErrorNotice message={error.message} onRetry={() => void refresh()} />
      </section>
    );
  }
  if (!course) {
    return (
      <section className="page settings-page">
        <SkeletonHeader label="Loading settings" />
        <div className="home-gap" />
        <div className="card settings-card">
          <SkeletonText lines={5} label="Loading course details" />
        </div>
      </section>
    );
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSaveError("");
    try {
      const updated = await api<Course>(base, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(readCourseFields(event.currentTarget)),
      });
      await refresh(updated, { revalidate: false });
      void mutate("/api/instructor/courses");
      setEditing(false);
      toast("Course details saved");
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : "Couldn’t save the course details. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const details: [string, React.ReactNode][] = [
    ["Name", course.name],
    ["Code", course.code],
    ["Description", course.description || <span className="muted">None</span>],
    ["Term", course.term],
    [
      "Course colour",
      <span className={`settings-colour theme-${course.color}`} key="colour">
        <span className="course-dot" aria-hidden />
        {COLOURS.find((item) => item.value === course.color)?.label}
      </span>,
    ],
    ["Created", formatDate(course.created_at)],
  ];

  return (
    <section className="page settings-page">
      <PageHeader eyebrow={course.code} title="Settings" />

      <section className="card settings-card" aria-labelledby="details-title">
        <div className="settings-card-head">
          <h2 id="details-title">Course details</h2>
          {!editing && (
            <button className="button small secondary" onClick={() => { setSaveError(""); setEditing(true); }}>
              <Pencil size={15} />
              Edit
            </button>
          )}
        </div>
        {editing ? (
          <form onSubmit={save}>
            <fieldset disabled={saving} className="settings-form">
              {saveError && <ErrorNotice message={saveError} />}
              <CourseFields initial={course} autoFocus />
            </fieldset>
            <div className="settings-form-actions">
              <button type="button" className="button secondary" disabled={saving} onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button className="button primary" disabled={saving}>
                {saving && <LoaderCircle size={17} className="animate-spin" />}
                {saving ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        ) : (
          <dl className="settings-details">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section className="card settings-card settings-danger" aria-labelledby="danger-title">
        <h2 id="danger-title">Danger zone</h2>
        <p>
          Deleting {course.code} removes all {plural(course.document_count, "material")}
          {sets ? `, ${plural(sets.length, "checkpoint")}` : ""}, every response and every report. This can&apos;t be undone.
        </p>
        <div className="settings-danger-actions">
          <button className="button danger" disabled={uploadsRunning > 0} onClick={() => setDeleting(true)}>
            <Trash2 size={16} />
            Delete course
          </button>
          {uploadsRunning > 0 && (
            <span className="field-hint settings-danger-hint">
              <Info size={13} aria-hidden />
              Unavailable while {plural(uploadsRunning, "upload is", "uploads are")} in progress.
            </span>
          )}
        </div>
      </section>
      {deleting && <DeleteCourseDialog course={course} onClose={() => setDeleting(false)} />}
    </section>
  );
}
