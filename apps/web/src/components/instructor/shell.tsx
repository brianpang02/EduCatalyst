"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarClock, CircleHelp, Home, Layers, LogOut, Menu, Settings, Users, Waypoints, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import type { Course, CourseEnrolment, Instructor, QuestionSetSummary } from "@/lib/types";
import { Dialog, ErrorNotice, Loading, PlainShell } from "../ui";
import { Logo } from "../ui/logo";

type Crumb = { label: string; href?: string };

const sections = [
  { key: "materials", label: "Materials" },
  { key: "students", label: "Students" },
  { key: "schedule", label: "Schedule" },
  { key: "settings", label: "Settings" },
] as const;

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?";
}

// Splits /instructor/courses/{id}/{rest...} into the course id and the remaining segments.
function parsePath(path: string) {
  const match = path.match(/^\/instructor\/courses\/([^/]+)(?:\/(.*))?$/);
  return match ? { courseId: match[1], rest: (match[2] ?? "").split("/").filter(Boolean) } : null;
}

// The breadcrumb comes from the path, so every page gets one without passing it down.
function breadcrumb(path: string, course: Course | undefined, sets: QuestionSetSummary[] | undefined): Crumb[] {
  const parsed = parsePath(path);
  if (!parsed) return [{ label: "Home" }];
  const base = `/instructor/courses/${parsed.courseId}`;
  const courseCrumb: Crumb = { label: course?.code ?? "Course", href: base };
  const [section, param, child] = parsed.rest;
  const weekCrumb = (week: number | undefined, link: boolean): Crumb =>
    week === undefined ? { label: "Week" } : { label: `Week ${week}`, href: link ? `${base}/weeks/${week}` : undefined };

  if (!section) return [courseCrumb, { label: "Weeks" }];
  if (section === "weeks" && param) {
    const week = Number(param);
    if (child === "new") return [courseCrumb, weekCrumb(week, true), { label: "Draft questions" }];
    if (child === "insights") return [courseCrumb, weekCrumb(week, true), { label: "Insights" }];
    return [courseCrumb, weekCrumb(week, false)];
  }
  if (section === "checkpoints" && param) {
    const set = sets?.find((item) => item.id === param);
    const sameWeek = (sets ?? []).filter((item) => item.week === set?.week).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    const label = set ? `Checkpoint ${sameWeek.indexOf(set) + 1}` : "Checkpoint";
    const trail = [courseCrumb, weekCrumb(set?.week, true)];
    if (child === "results") return [...trail, { label, href: `${base}/checkpoints/${param}` }, { label: "Results" }];
    return [...trail, { label }];
  }
  const named = sections.find((item) => item.key === section);
  return [courseCrumb, { label: named?.label ?? "Course" }];
}

export function InstructorShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { data: instructor, error: instructorError, isValidating, mutate: retryInstructor } = useSWR<Instructor>("/api/instructor/auth/me", api, { shouldRetryOnError: false });
  const loginRequired = instructorError?.message?.includes("login required");
  const { data: courseList } = useSWR<Course[]>(instructor ? "/api/instructor/courses" : null, api);
  const courses = courseList ?? [];
  const parsed = parsePath(path);
  const active = courses.find((course) => course.id === parsed?.courseId);
  const { data: enrolments } = useSWR<CourseEnrolment[]>(active ? `/api/instructor/courses/${active.id}/enrolments` : null, api);
  // Only checkpoint pages need the sets, to name the week and checkpoint in the breadcrumb.
  const onCheckpoint = parsed?.rest[0] === "checkpoints";
  const { data: sets } = useSWR<QuestionSetSummary[]>(active && onCheckpoint ? `/api/instructor/courses/${active.id}/question-sets` : null, api);
  const crumbs = breadcrumb(path, active, sets);
  // Hold the breadcrumb back until its names are known, so it never flashes "Course / Week".
  const crumbsReady = !parsed || (courseList !== undefined && (!active || !onCheckpoint || sets !== undefined));

  useEffect(() => {
    if (loginRequired && !isValidating) {
      router.replace(`/instructor/login?next=${encodeURIComponent(path)}`);
    }
  }, [loginRequired, isValidating, path, router]);

  // Close the drawer after navigating (and on any link in it, even the current page's), and on
  // Escape. Closing it with Escape, the scrim or X puts focus back on the menu button.
  useEffect(() => setOpen(false), [path]);
  function dismissDrawer() {
    setOpen(false);
    menuButton.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function logout() {
    await api("/api/instructor/auth/logout", { method: "POST" });
    // A full page load clears this instructor's cached course data from memory.
    window.location.replace("/instructor/login");
  }

  if (loginRequired) return null;
  if (!instructor) {
    return (
      <PlainShell>
        {instructorError
          ? <ErrorNotice message={instructorError.message} onRetry={() => void retryInstructor()} />
          : <Loading label="Checking your session…" />}
      </PlainShell>
    );
  }

  const section = parsed?.rest[0];
  const weeksActive = !!parsed && (!section || section === "weeks" || section === "checkpoints");
  const current = (match: boolean) => (match ? "page" : undefined);

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {open && <button type="button" className="sidebar-scrim" aria-label="Close navigation" tabIndex={-1} onClick={dismissDrawer} />}
      <aside className={`shell-sidebar ${open ? "is-open" : ""}`} aria-label="Navigation">
        <div className="shell-logo">
          <Logo href="/instructor" size={34} />
          <button ref={closeButton} type="button" className="icon-button shell-close" aria-label="Close navigation" onClick={dismissDrawer}>
            <X size={20} />
          </button>
        </div>
        <nav aria-label="Main navigation" onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setOpen(false); }}>
          <Link className="shell-link" href="/instructor" aria-current={current(path === "/instructor")}>
            <Home size={17} aria-hidden />
            Home
          </Link>
          {courses.length > 0 && <div className="shell-section">Courses</div>}
          {courses.map((course) => {
            const base = `/instructor/courses/${course.id}`;
            const isActive = course.id === active?.id;
            return (
              <div key={course.id} className="shell-course">
                <Link href={base} title={`${course.code} · ${course.name}`} className={`shell-link ${isActive ? "is-current-course" : ""}`}>
                  <span className={`course-dot theme-${course.color}`} aria-hidden />
                  <span className="shell-course-code">{course.code}</span>
                  <span className="shell-course-name">{course.name}</span>
                </Link>
                {isActive && (
                  <div className="shell-sub">
                    <Link className="shell-link" href={base} aria-current={current(weeksActive)}>
                      <Waypoints size={16} aria-hidden />
                      Weeks
                    </Link>
                    <Link className="shell-link" href={`${base}/materials`} aria-current={current(section === "materials")}>
                      <Layers size={16} aria-hidden />
                      Materials
                      <span className="shell-count">{course.document_count}</span>
                    </Link>
                    <Link className="shell-link" href={`${base}/students`} aria-current={current(section === "students")}>
                      <Users size={16} aria-hidden />
                      Students
                      {enrolments && <span className="shell-count">{enrolments.length}</span>}
                    </Link>
                    <Link className="shell-link" href={`${base}/schedule`} aria-current={current(section === "schedule")}>
                      <CalendarClock size={16} aria-hidden />
                      Schedule
                    </Link>
                    <Link className="shell-link" href={`${base}/settings`} aria-current={current(section === "settings")}>
                      <Settings size={16} aria-hidden />
                      Settings
                    </Link>
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div className="shell-account">
          <span className="avatar" aria-hidden>{initials(instructor.name)}</span>
          <div className="shell-account-text">
            <strong title={instructor.name}>{instructor.name}</strong>
            <span title={instructor.email}>{instructor.email}</span>
          </div>
          <button type="button" className="icon-button" aria-label="Log out" title="Log out" onClick={() => void logout()}>
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      <div className="shell-main">
        <header className="shell-top">
          <button ref={menuButton} type="button" className="icon-button shell-menu" aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(true)}>
            <Menu size={20} />
          </button>
          <nav aria-label="Breadcrumb" className="breadcrumbs">
            <ol hidden={!crumbsReady}>
              {crumbs.map((crumb, index) => {
                const last = index === crumbs.length - 1;
                return (
                  <li key={`${crumb.label}-${index}`}>
                    {last || !crumb.href ? (
                      <span className={last ? "breadcrumb-current" : undefined} aria-current={last ? "page" : undefined}>{crumb.label}</span>
                    ) : (
                      <Link href={crumb.href}>{crumb.label}</Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
          <button type="button" className="icon-button" aria-label="How EduCatalyst works" title="How EduCatalyst works" onClick={() => setHelp(true)}>
            <CircleHelp size={19} />
          </button>
        </header>
        <main id="main" className="shell-content">
          {children}
        </main>
      </div>
      {help && <HelpDialog onClose={() => setHelp(false)} />}
    </div>
  );
}

// The weekly loop in five steps, for a first-time instructor.
function HelpDialog({ onClose }: { onClose: () => void }) {
  const steps: [string, string][] = [
    ["Upload the lecture", "Add the week’s slides under Materials. EduCatalyst reads them so questions can quote them."],
    ["Draft questions", "AI drafts choose-one and choose-all questions, with the misconception behind each wrong answer. Two AI checkers and a referee check every question against the slides."],
    ["Review and publish", "Leave out any question you don’t want. Left-out questions are removed when you publish."],
    ["Share the QR", "Students scan it in class, answer on their phones and say how sure they are."],
    ["Close and create insights", "See results as they come in. When the week is done, create a class report and, if you like, personal reviews for students."],
  ];
  return (
    <Dialog title="How EduCatalyst works" eyebrow="Your weekly loop" onClose={onClose}>
      <ol className="help-steps">
        {steps.map(([title, body], index) => (
          <li key={title}>
            <span className="help-step-number" aria-hidden>{index + 1}</span>
            <div>
              <strong>{title}</strong>
              <p>{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
