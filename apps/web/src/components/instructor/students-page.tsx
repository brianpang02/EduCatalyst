"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { Maximize2, Search, UserMinus, Users, X } from "lucide-react";
import { api, formatDate } from "@/lib/api";
import type { Course, CourseEnrolment } from "@/lib/types";
import { Dialog, EmptyState, ErrorNotice, Menu, PageHeader, QrPanel, SkeletonBlock, SkeletonHeader, SkeletonRows, useToast } from "../ui";
import { QrPresent } from "./materials/qr-present";

type Sort = "name" | "recent";

export function StudentsPage({ courseId }: { courseId: string }) {
  const base = `/api/instructor/courses/${courseId}`;
  const { data: course, error, isLoading, mutate: refreshCourse } = useSWR<Course>(base, api);
  // The same key as the sidebar count, so removing a student updates both.
  const { data: enrolments = [], error: enrolmentError, isLoading: loadingEnrolments, mutate: refreshEnrolments } = useSWR<CourseEnrolment[]>(
    course ? `${base}/enrolments` : null,
    api,
  );
  const toast = useToast();
  const [origin, setOrigin] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [presenting, setPresenting] = useState(false);
  const [toRemove, setToRemove] = useState<CourseEnrolment | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");

  // The link uses the address the instructor opened the portal on, so it is known only in the browser.
  useEffect(() => setOrigin(window.location.origin), []);

  async function remove() {
    if (!toRemove) return;
    setRemoving(true);
    setRemoveError("");
    try {
      await api(`${base}/enrolments/${toRemove.id}`, { method: "DELETE" });
      await refreshEnrolments();
      toast(`${toRemove.name} removed from ${course?.code}`);
      setToRemove(null);
    } catch (cause) {
      setRemoveError(cause instanceof Error ? cause.message : "Couldn't remove this student. Try again.");
    } finally {
      setRemoving(false);
    }
  }

  if (isLoading) {
    return (
      <section className="page students-page">
        <SkeletonHeader label="Loading students" />
        <SkeletonBlock height={220} label="Loading students" />
      </section>
    );
  }
  if (error || !course) {
    return (
      <section className="page students-page">
        <ErrorNotice message={error?.message ?? "Couldn't load this course."} onRetry={() => void refreshCourse()} />
      </section>
    );
  }

  const enrolmentUrl = origin ? `${origin}/student/enrol/${course.enrolment_token}` : "";
  const query = search.trim().toLowerCase();
  const shown = enrolments
    .filter((enrolment) => [enrolment.name, enrolment.student_id, enrolment.email].some((value) => value.toLowerCase().includes(query)))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b.enrolled_at.localeCompare(a.enrolled_at)));

  return (
    <section className="page students-page">
      <PageHeader
        title="Students"
        meta={
          <span>
            {loadingEnrolments ? "Loading…" : `${enrolments.length} enrolled`} · Results and notes are shown without names.
          </span>
        }
      />

      <div className="card students-qr">
        {enrolmentUrl ? (
          <QrPanel
            url={enrolmentUrl}
            size={176}
            title={`Students scan to join ${course.code}`}
            note={`Show this in your first lecture. Students scan it, sign in and join ${course.code}.`}
            qrTitle="Course enrolment QR code"
            linkLabel="Course enrolment link"
            openLabel="Open enrolment page"
          >
            <button type="button" className="button primary" onClick={() => setPresenting(true)}>
              <Maximize2 size={16} aria-hidden />
              Present full screen
            </button>
          </QrPanel>
        ) : (
          <SkeletonBlock height={176} label="Loading enrolment link" />
        )}
      </div>

      {enrolmentError ? (
        <ErrorNotice message={enrolmentError.message} onRetry={() => void refreshEnrolments()} />
      ) : loadingEnrolments ? (
        <SkeletonRows rows={5} label="Loading students" />
      ) : enrolments.length === 0 ? (
        <EmptyState
          icon={<Users size={28} strokeWidth={1.5} />}
          title="No students enrolled yet"
          body="Share the QR code above. Students appear here as soon as they join."
        />
      ) : (
        <>
          <div className="students-toolbar">
            <label className="search-field">
              <Search size={17} aria-hidden />
              <input aria-label="Search students" placeholder="Search name, ID or email" value={search} onChange={(event) => setSearch(event.target.value)} />
              {search && (
                <button className="icon-button small" aria-label="Clear search" onClick={() => setSearch("")}>
                  <X size={15} />
                </button>
              )}
            </label>
            <label className="select-field">
              <span className="sr-only">Sort students</span>
              <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                <option value="name">Sort: Name</option>
                <option value="recent">Sort: Recently joined</option>
              </select>
            </label>
            <span className="students-count">
              {shown.length === enrolments.length ? `${enrolments.length} students` : `${shown.length} of ${enrolments.length}`}
            </span>
          </div>
          {shown.length === 0 ? (
            <EmptyState
              icon={<Search size={26} />}
              title="No matching students"
              action={<button className="button secondary" onClick={() => setSearch("")}>Clear search</button>}
            />
          ) : (
            <div className="card students-table-wrap">
              <table className="students-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Student ID</th>
                    <th>Email</th>
                    <th>Joined</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((enrolment) => (
                    <tr key={enrolment.id}>
                      <td className="students-name">{enrolment.name}</td>
                      <td className="students-id">{enrolment.student_id}</td>
                      <td className="students-email">{enrolment.email}</td>
                      <td className="students-date">{formatDate(enrolment.enrolled_at)}</td>
                      <td className="students-actions">
                        <Menu
                          label={`More for ${enrolment.name}`}
                          items={[{
                            label: "Remove from course",
                            icon: <UserMinus size={16} aria-hidden />,
                            danger: true,
                            onSelect: () => {
                              setRemoveError("");
                              setToRemove(enrolment);
                            },
                          }]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {toRemove && (
        <Dialog title={`Remove ${toRemove.name} from ${course.code}?`} onClose={() => setToRemove(null)} busy={removing}>
          <div className="form-body">
            <p>They lose access to this course and its checkpoints. Their saved answers are kept but stop counting in class results, and existing class reports are marked out of date.</p>
            {removeError && <ErrorNotice message={removeError} />}
          </div>
          <div className="dialog-footer">
            <button className="button secondary" disabled={removing} onClick={() => setToRemove(null)} autoFocus data-autofocus>
              Cancel
            </button>
            <button className="button danger" disabled={removing} onClick={() => void remove()}>
              {removing ? "Removing…" : "Remove"}
            </button>
          </div>
        </Dialog>
      )}
      {presenting && enrolmentUrl && (
        <QrPresent
          url={enrolmentUrl}
          title={`Scan to join ${course.code}`}
          caption={course.name}
          onClose={() => setPresenting(false)}
        />
      )}
    </section>
  );
}
