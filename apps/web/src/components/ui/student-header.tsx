"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import useSWR from "swr";
import { BookOpen, ChevronDown, LogOut } from "lucide-react";
import { api } from "@/lib/api";
import type { Student, StudentDashboard } from "@/lib/types";
import { Menu } from "./menu";
import { clearSavedCheckpoints } from "../student/saved-answers";
import { Logo } from "./logo";

// Pages that draw their own, slimmer header: the checkpoint answering flow keeps the phone
// screen for the question, so it renders <StudentHeader title=… /> itself.
const OWN_HEADER = [/^\/student\/checkpoints\//];

export function StudentHeader({ title }: {
  // A short centred title, such as "IS4401 · Week 6". Without it the header shows My courses.
  title?: string;
}) {
  const path = usePathname();
  // Not signed in is normal here (the page itself sends the student to log in), so no retry.
  const { data: student } = useSWR<Pick<Student, "name">>("/api/student/auth/me", api, { shouldRetryOnError: false, revalidateOnFocus: false });
  // Inside a course, a switcher lists the student's other courses (PLAN section 3).
  const courseId = title ? null : path.match(/^\/student\/courses\/([a-f0-9]{32})(?:\/|$)/)?.[1] ?? null;

  async function logout() {
    // Answers kept on this device for unfinished checkpoints go with the student.
    clearSavedCheckpoints();
    try {
      await api("/api/student/auth/logout", { method: "POST" });
    } catch {
      // Signed out or not, the sign-in page comes next.
    } finally {
      // A full page load clears this student's cached data from memory.
      window.location.replace("/login");
    }
  }

  return (
    <header className="student-header">
      <div className="student-header-inner">
        <Logo href="/student" size={30} wordmark={!title} />
        {title && <span className="student-header-title">{title}</span>}
        <nav className="student-header-nav" aria-label="Account">
          {courseId && student && <CourseSwitcher courseId={courseId} />}
          {!title && (
            <Link href="/student" className="student-header-link" aria-current={path === "/student" ? "page" : undefined}>
              <BookOpen size={17} aria-hidden />
              <span>My courses</span>
            </Link>
          )}
          {student && (
            <>
              <span className="student-header-name muted student-header-hide-phone" title={student.name}>{student.name}</span>
              <button type="button" className="icon-button" aria-label="Log out" title="Log out" onClick={() => void logout()}>
                <LogOut size={18} />
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

// Shows the course you are in; opening it lists your other courses. Hidden with only one course.
function CourseSwitcher({ courseId }: { courseId: string }) {
  const router = useRouter();
  const { data } = useSWR<StudentDashboard>("/api/student/dashboard", api, { shouldRetryOnError: false, revalidateOnFocus: false });
  const courses = data?.courses ?? [];
  const current = courses.find((course) => course.id === courseId);
  if (!current || courses.length < 2) return null;
  return (
    <div className="student-header-switcher">
      <Menu
        label="Switch course"
        align="left"
        trigger={
          <>
            <span className={`course-dot theme-${current.color}`} aria-hidden />
            <span className="student-header-switcher-code">{current.code}</span>
            <span className="sr-only">, switch course</span>
            <ChevronDown size={15} aria-hidden />
          </>
        }
        items={courses
          .filter((course) => course.id !== courseId)
          .map((course) => ({
            label: `${course.code} · ${course.name}`,
            icon: <span className={`course-dot theme-${course.color}`} aria-hidden />,
            onSelect: () => router.push(`/student/courses/${course.id}`),
          }))}
      />
    </div>
  );
}

// The student layout's header. Hidden on pages that render their own.
export function StudentLayoutHeader() {
  const path = usePathname();
  if (OWN_HEADER.some((pattern) => pattern.test(path))) return null;
  return <StudentHeader />;
}
