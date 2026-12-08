"use client";

import Link from "next/link";
import useSWR from "swr";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ArrowDownWideNarrow, ChevronRight, LayoutGrid, Link2, List, Play, QrCode, Search, SlidersHorizontal, X,
} from "lucide-react";
import { api } from "@/lib/api";
import type { StudentDashboard } from "@/lib/types";
import { AiDot, EmptyState, Segmented, Skeleton, SkeletonRows, StatusChip } from "../ui";
import { CourseDot, LoadFailed, StudentPage, shortDate, useLoginRedirect } from "./shared";

// Search, the term filter, sort and the grid or list choice only help with a long list.
const TOOLBAR_FROM = 7;

export function StudentDashboardPage() {
  const { data, error, mutate, isValidating } = useSWR<StudentDashboard>("/api/student/dashboard", api, { shouldRetryOnError: false });
  const redirecting = useLoginRedirect(error, isValidating, "/student");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState("recent");
  const [view, setView] = useState<"grid" | "list">("grid");

  const courses = useMemo(() => {
    if (!data) return [];
    return data.courses
      .filter((course) => `${course.name} ${course.code}`.toLowerCase().includes(search.toLowerCase()) && (!term || course.term === term))
      .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : new Date(b.enrolled_at).getTime() - new Date(a.enrolled_at).getTime());
  }, [data, search, sort, term]);

  if (redirecting) return null;
  if (!data) {
    return error ? <StudentPage><LoadFailed message={error.message} onRetry={() => void mutate()} /></StudentPage> : <DashboardSkeleton />;
  }

  const upNext = data.up_next ?? [];
  const reviews = data.recent_reviews ?? [];
  const many = data.courses.length >= TOOLBAR_FROM;

  if (data.courses.length === 0) {
    return (
      <StudentPage>
        <Greeting data={data} />
        <NoCourses />
      </StudentPage>
    );
  }

  return (
    <StudentPage>
      <Greeting data={data} />
      <div className={`stu-home ${many ? "is-many" : ""}`}>
        <section className="stu-home-main" aria-labelledby="up-next-title">
          <h2 id="up-next-title" className="stu-section-title">Up next</h2>
          {upNext.length === 0 ? (
            <p className="stu-quiet-note">You&rsquo;re all caught up. Open checkpoints appear here when your instructor shares one.</p>
          ) : (
            <div className="stu-stack">
              {upNext.map((set) => (
                <article className={`stu-next card theme-${set.course_color}`} key={set.id}>
                  <div className="stu-next-text">
                    <p className="stu-kicker">{set.course_code} · Week {set.week}</p>
                    <h3>Week {set.week} checkpoint</h3>
                    <p className="muted">
                      {set.question_count} {set.question_count === 1 ? "question" : "questions"} · Opened {shortDate(set.published_at ?? set.created_at)}
                    </p>
                  </div>
                  <StatusChip tone="live">Open</StatusChip>
                  <Link className="button primary stu-next-action" href={`/student/checkpoints/${set.share_token}`}>
                    <Play size={16} aria-hidden />
                    Start
                  </Link>
                </article>
              ))}
            </div>
          )}

          {reviews.length > 0 && (
            <>
              <h2 className="stu-section-title stu-section-gap">Recent reviews</h2>
              <div className="stu-stack">
                {reviews.map((review) => (
                  <article className={`stu-next card theme-${review.course_color}`} key={`${review.course_id}-${review.week}`}>
                    <div className="stu-next-text">
                      <p className="stu-kicker">{review.course_code} · Week {review.week}</p>
                      <h3>Your personal review is ready</h3>
                      <p className="muted stu-ai-line">
                        <AiDot />
                        {review.status === "stale" ? "Based on an earlier version of the checkpoint" : `Created ${shortDate(review.generated_at)}`}
                      </p>
                    </div>
                    <Link className="button secondary stu-next-action" href={`/student/courses/${review.course_id}/insights/${review.week}`}>
                      Read review
                    </Link>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="stu-home-courses" aria-labelledby="courses-title">
          <h2 id="courses-title" className="stu-section-title">
            My courses <span className="stu-count">{data.courses.length}</span>
          </h2>
          {many && (
            <div className="stu-toolbar">
              <label className="stu-search">
                <Search size={17} aria-hidden />
                <input aria-label="Search courses" placeholder="Search courses" value={search} onChange={(event) => setSearch(event.target.value)} />
                {search && <button type="button" className="icon-button small" aria-label="Clear search" onClick={() => setSearch("")}><X size={15} /></button>}
              </label>
              <label className="stu-select">
                <SlidersHorizontal size={16} aria-hidden />
                <select aria-label="Filter by term" value={term} onChange={(event) => setTerm(event.target.value)}>
                  <option value="">All terms</option>
                  {Array.from(new Set(data.courses.map((course) => course.term))).map((value) => <option key={value}>{value}</option>)}
                </select>
              </label>
              <label className="stu-select">
                <ArrowDownWideNarrow size={16} aria-hidden />
                <select aria-label="Sort courses" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="recent">Recently enrolled</option>
                  <option value="name">Course name</option>
                </select>
              </label>
              <Segmented
                label="Course view"
                value={view}
                onChange={setView}
                options={[
                  { value: "list", label: null, icon: <List size={18} />, ariaLabel: "List view" },
                  { value: "grid", label: null, icon: <LayoutGrid size={17} />, ariaLabel: "Grid view" },
                ]}
              />
            </div>
          )}
          {courses.length === 0 ? (
            <EmptyState
              icon={<Search size={22} />}
              title="No matching courses"
              headingLevel={3}
              action={<button type="button" className="button secondary" onClick={() => { setSearch(""); setTerm(""); }}>Clear filters</button>}
            />
          ) : (
            <ul className={`stu-courses ${many && view === "grid" ? "is-grid" : "card"}`}>
              {courses.map((course) => (
                <li key={course.id}>
                  <Link href={`/student/courses/${course.id}`} className={`stu-course theme-${course.color}`}>
                    <CourseDot color={course.color} />
                    <span className="stu-course-text">
                      <strong>{course.code}</strong>
                      <span>{course.name}</span>
                      <span className="stu-course-term">{course.term}</span>
                    </span>
                    <ChevronRight size={18} className="stu-chevron" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </StudentPage>
  );
}

function Greeting({ data }: { data: StudentDashboard }) {
  return (
    <header className="stu-greeting">
      <h1>Hi, {data.student.name}</h1>
      <p className="muted">{data.student.student_id} · {data.student.email}</p>
    </header>
  );
}

// A brand-new student: explain how to join, and accept a pasted join link.
function NoCourses() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");

  function join(event: React.FormEvent) {
    event.preventDefault();
    const value = link.trim();
    // A full link such as http://…/student/enrol/abc123, or just the code at its end.
    const token = value.match(/\/student\/enrol\/([A-Za-z0-9_-]+)/)?.[1] ?? (/^[A-Za-z0-9_-]{8,}$/.test(value) ? value : "");
    if (!token) {
      setError("That doesn't look like a course join link. Check it and try again.");
      return;
    }
    router.push(`/student/enrol/${token}`);
  }

  return (
    <div className="stu-state card">
      <span className="stu-state-icon" aria-hidden><QrCode size={24} /></span>
      <h2 className="stu-state-title">Scan your instructor&rsquo;s course QR to join</h2>
      <p className="muted">You aren&rsquo;t enrolled in any courses yet. Use your phone camera on the course QR, and the course appears here.</p>
      {open ? (
        <form className="stu-join-form" onSubmit={join} noValidate>
          <label className="field">
            Join link
            <input value={link} onChange={(event) => { setLink(event.target.value); setError(""); }} placeholder="Paste the link from your instructor" autoFocus />
          </label>
          {error && <p className="stu-field-error" role="alert">{error}</p>}
          <button className="button primary block">Open join link</button>
        </form>
      ) : (
        <div className="stu-state-actions">
          <button type="button" className="button secondary block" onClick={() => setOpen(true)}>
            <Link2 size={16} aria-hidden />
            I have a join link
          </button>
        </div>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <StudentPage>
      <div className="stu-greeting" role="status" aria-label="Loading your courses">
        <Skeleton width="min(320px, 70%)" height={30} radius={8} />
        <Skeleton width="min(260px, 55%)" />
      </div>
      <div className="stu-home">
        <div className="stu-home-main">
          <Skeleton width={90} height={16} />
          <div className="stu-stack" style={{ marginTop: 12 }}>
            <Skeleton height={112} radius={12} />
          </div>
        </div>
        <div className="stu-home-courses">
          <Skeleton width={110} height={16} />
          <div style={{ marginTop: 12 }}><SkeletonRows rows={2} label="Loading your courses" /></div>
        </div>
      </div>
    </StudentPage>
  );
}
