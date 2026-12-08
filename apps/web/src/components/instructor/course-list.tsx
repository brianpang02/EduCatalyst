"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { AlertCircle, ArrowDownWideNarrow, ArrowRight, BookOpen, CalendarDays, FileText, LayoutGrid, List, Plus, Search, SlidersHorizontal, Users, X } from "lucide-react";
import { api } from "@/lib/api";
import type { Course, CourseEnrolment, Instructor } from "@/lib/types";
import { CreateCourseDialog } from "./create-course-dialog";
import { plural } from "./course/course-data";
import { EmptyState, ErrorNotice, Skeleton, SkeletonCards, SkeletonHeader, StatusChip, useToast } from "../ui";

// Search, the term filter, sort and the view switch only help once there are many courses.
const TOOLBAR_AFTER = 6;

function greeting(hour = new Date().getHours()) {
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export function CourseList() {
  const { data, error, isLoading, mutate } = useSWR<Course[]>("/api/instructor/courses", api);
  const { data: instructor } = useSWR<Instructor>("/api/instructor/auth/me", api);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState("recent");
  const [view, setView] = useState<"grid" | "list">("grid");
  const router = useRouter();
  const toast = useToast();
  const courses = data || [];
  const showToolbar = courses.length > TOOLBAR_AFTER;
  const filtered = useMemo(
    () =>
      courses
        .filter((course) => !showToolbar || (`${course.name} ${course.code}`.toLowerCase().includes(search.toLowerCase()) && (!term || course.term === term)))
        .sort((a, b) => (showToolbar && sort === "name" ? a.name.localeCompare(b.name) : new Date(b.created_at).getTime() - new Date(a.created_at).getTime())),
    [data, search, term, sort, showToolbar],
  );
  const materials = courses.reduce((sum, course) => sum + course.document_count, 0);
  const needReview = courses.reduce((sum, course) => sum + course.review_count, 0);
  const listView = showToolbar && view === "list";
  const instructorName = instructor?.name;

  if (error) {
    return (
      <section className="page">
        <h1 className="home-title">Your courses</h1>
        <ErrorNotice message={error.message} onRetry={() => void mutate()} />
      </section>
    );
  }

  return (
    <section className="page">
      {isLoading ? (
        <>
          <SkeletonHeader label="Loading courses" />
          <div className="home-gap" />
          <SkeletonCards count={3} label="Loading courses" />
        </>
      ) : (
        <>
          <header className="page-header">
            <div className="page-header-text">
              <h1 className="home-title">{instructorName ? `${greeting()}, ${instructorName}` : "Your courses"}</h1>
              <div className="page-header-meta" aria-label="Workspace totals">
                <span>{plural(courses.length, "course")}</span>
                {courses.length > 0 && <span>{plural(materials, "material")}</span>}
                {needReview > 0 && (
                  <span className="home-review">
                    <AlertCircle size={14} aria-hidden />
                    {needReview} need review
                  </span>
                )}
              </div>
            </div>
            {courses.length > 0 && (
              <div className="page-header-actions">
                <button className="button primary" onClick={() => setCreating(true)}>
                  <Plus size={18} />
                  New course
                </button>
              </div>
            )}
          </header>
          {showToolbar && (
            <div className="toolbar home-toolbar">
              <label className="search-field">
                <Search size={17} />
                <input aria-label="Search courses" placeholder="Search courses" value={search} onChange={(event) => setSearch(event.target.value)} />
                {search && (
                  <button className="icon-button small" aria-label="Clear search" onClick={() => setSearch("")}>
                    <X size={15} />
                  </button>
                )}
              </label>
              <label className="select-field">
                <SlidersHorizontal size={16} />
                <select aria-label="Filter by term" value={term} onChange={(event) => setTerm(event.target.value)}>
                  <option value="">All terms</option>
                  {Array.from(new Set(courses.map((course) => course.term))).map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="select-field">
                <ArrowDownWideNarrow size={16} />
                <select aria-label="Sort courses" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="recent">Recently created</option>
                  <option value="name">Course name</option>
                </select>
              </label>
              <div className="segmented" aria-label="Course view">
                <button title="Grid view" aria-label="Grid view" aria-pressed={view === "grid"} onClick={() => setView("grid")}>
                  <LayoutGrid size={17} />
                </button>
                <button title="List view" aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")}>
                  <List size={18} />
                </button>
              </div>
            </div>
          )}
          {filtered.length > 0 ? (
            <div className={`course-tiles ${listView ? "is-list" : ""}`}>
              {filtered.map((course) => (
                <CourseTile course={course} key={course.id} />
              ))}
              {!listView && (
                <button type="button" className="course-tile-new" onClick={() => setCreating(true)}>
                  <span className="course-tile-new-icon" aria-hidden>
                    <Plus size={18} />
                  </span>
                  <strong>New course</strong>
                  <span>Code, name, term and a colour</span>
                </button>
              )}
            </div>
          ) : courses.length > 0 ? (
            <EmptyState
              icon={<Search size={20} />}
              title="No matching courses"
              body={search ? `Nothing matches "${search}".` : "No course matches these filters."}
              action={
                <button className="button secondary" onClick={() => { setSearch(""); setTerm(""); }}>
                  Clear filters
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={<BookOpen size={20} />}
              title="No courses yet"
              body="Create your first course, then upload a Week 1 lecture."
              action={
                <button className="button primary" onClick={() => setCreating(true)}>
                  <Plus size={17} />
                  Create your first course
                </button>
              }
            />
          )}
        </>
      )}
      {creating && (
        <CreateCourseDialog
          onClose={() => setCreating(false)}
          onCreated={(course) => {
            void mutate();
            setCreating(false);
            toast(`${course.code} created`);
            router.push(`/instructor/courses/${course.id}`);
          }}
        />
      )}
    </section>
  );
}

function CourseTile({ course }: { course: Course }) {
  // The course list has no student count, so each card asks for its own roster.
  const { data: enrolments, error } = useSWR<CourseEnrolment[]>(`/api/instructor/courses/${course.id}/enrolments`, api);
  return (
    <Link href={`/instructor/courses/${course.id}`} className={`course-tile theme-${course.color}`}>
      <div className="course-tile-top">
        <span className="course-tile-icon" aria-hidden>
          <BookOpen size={18} strokeWidth={1.8} />
        </span>
        <span className="course-tile-code">{course.code}</span>
      </div>
      <div className="course-tile-body">
        <h2>{course.name}</h2>
        <p className="course-tile-term">
          <CalendarDays size={14} aria-hidden />
          {course.term}
        </p>
      </div>
      <div className="course-tile-foot">
        <span>
          <Users size={14} aria-hidden />
          {enrolments ? plural(enrolments.length, "student") : error ? "Students" : <Skeleton width={70} height={12} />}
        </span>
        <span>
          <FileText size={14} aria-hidden />
          {plural(course.document_count, "material")}
        </span>
        {course.review_count > 0 && (
          <StatusChip tone="warning" icon={<AlertCircle size={12} />}>
            {course.review_count} need review
          </StatusChip>
        )}
        <ArrowRight size={17} className="course-tile-arrow" aria-hidden />
      </div>
    </Link>
  );
}
