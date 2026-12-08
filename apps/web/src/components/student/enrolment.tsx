"use client";

import Link from "next/link";
import useSWR from "swr";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, CheckCircle2, Link2Off, LoaderCircle } from "lucide-react";
import { api } from "@/lib/api";
import type { StudentEnrolmentPreview } from "@/lib/types";
import { ErrorNotice, Skeleton, useToast } from "../ui";
import { LoadFailed, StudentPage, useLoginRedirect } from "./shared";

// A course join link: show the course first, then join with one tap.
export function StudentEnrolment({ token }: { token: string }) {
  const router = useRouter();
  const toast = useToast();
  const { data, error, mutate, isValidating } = useSWR<StudentEnrolmentPreview>(`/api/student/enrolments/${token}`, api, {
    shouldRetryOnError: false,
    revalidateOnFocus: false,
  });
  const redirecting = useLoginRedirect(error, isValidating, `/student/enrol/${token}`);
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState("");

  async function join() {
    if (!data || busy) return;
    setBusy(true);
    setJoinError("");
    try {
      await api(`/api/student/enrolments/${token}`, { method: "POST" });
      toast(`You've joined ${data.course.code}`);
      router.replace(`/student/courses/${data.course.id}`);
    } catch (cause) {
      if (cause instanceof Error && cause.message.toLowerCase().includes("login required")) {
        router.replace(`/login?next=${encodeURIComponent(`/student/enrol/${token}`)}`);
        return;
      }
      setJoinError(cause instanceof Error ? cause.message : "Couldn't join this course. Try again.");
      setBusy(false);
    }
  }

  if (redirecting) return null;
  if (error) {
    return (
      <StudentPage className="stu-narrow">
        {["Course enrolment link not found.", "Not found."].includes(error.message) ? (
          <div className="stu-state card">
            <span className="stu-state-icon is-neutral" aria-hidden><Link2Off size={22} /></span>
            <h1 className="stu-state-title">This join link doesn&rsquo;t work</h1>
            <p className="muted">Check that the whole link was copied, or ask your instructor to share the course QR again.</p>
            <div className="stu-state-actions"><Link className="button secondary block" href="/student">Back to my courses</Link></div>
          </div>
        ) : <LoadFailed message={error.message} onRetry={() => void mutate()} />}
      </StudentPage>
    );
  }
  if (!data) {
    return (
      <StudentPage className="stu-narrow">
        <div className="stu-join card" role="status" aria-label="Loading course">
          <Skeleton width={140} height={12} />
          <Skeleton height={28} radius={8} />
          <Skeleton width="50%" />
          <Skeleton height={48} radius={8} />
        </div>
      </StudentPage>
    );
  }

  const { course } = data;
  return (
    <StudentPage className="stu-narrow">
      <h1 className="stu-join-heading">{data.already_enrolled ? "You're already in this course" : "Join a course"}</h1>
      <article className={`stu-join card theme-${course.color}`}>
        <p className="stu-kicker">{course.code} · {course.term}</p>
        <h2>{course.name}</h2>
        {course.instructors.length > 0 && <p className="muted">{course.instructors.join(", ")}</p>}
        {course.description && <p className="stu-join-description">{course.description}</p>}
        <ul className="stu-join-points">
          <li><Check size={16} aria-hidden />Weekly checkpoints, answered on your phone</li>
          <li><Check size={16} aria-hidden />A personal review when your instructor creates one</li>
        </ul>
        {joinError && <ErrorNotice message={joinError} />}
        {data.already_enrolled ? (
          <>
            <p className="stu-joined"><CheckCircle2 size={18} aria-hidden />You&rsquo;re enrolled in {course.code}.</p>
            <Link className="button primary large block" href={`/student/courses/${course.id}`}>Go to {course.code}</Link>
          </>
        ) : (
          <button type="button" className="button primary large block" disabled={busy} onClick={() => void join()}>
            {busy && <LoaderCircle size={17} className="animate-spin" aria-hidden />}
            {busy ? "Joining…" : `Join ${course.code}`}
          </button>
        )}
      </article>
      <Link className="button ghost block stu-section-gap" href="/student">Back to my courses</Link>
    </StudentPage>
  );
}
