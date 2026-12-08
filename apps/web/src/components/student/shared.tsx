"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import type { ConfidenceLevel } from "@/lib/types";

// Stored values stay low / medium / high. These are the words students see.
export const CONFIDENCE: { value: ConfidenceLevel; label: string; meaning: string }[] = [
  { value: "low", label: "Not too sure", meaning: "I'm unsure or guessing" },
  { value: "medium", label: "Fairly sure", meaning: "I think so, but not fully" },
  { value: "high", label: "Certain", meaning: "I could explain why" },
];

export function confidenceLabel(value: string) {
  return CONFIDENCE.find((level) => level.value === value)?.label ?? value;
}

export const letter = (index: number) => String.fromCharCode(65 + index);

// "4 Nov", or "4 Nov 2025" for another year.
export function shortDate(value: string) {
  const date = new Date(value);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}

export function isLoginError(error: unknown) {
  return error instanceof Error && error.message.toLowerCase().includes("login required");
}

// Sends a signed-out student to log in, coming back to `next` afterwards.
// Returns true while that happens, so the page can render nothing.
export function useLoginRedirect(error: unknown, isValidating: boolean, next: string) {
  const router = useRouter();
  const needsLogin = isLoginError(error);
  useEffect(() => {
    if (needsLogin && !isValidating) router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [needsLogin, isValidating, next, router]);
  return needsLogin;
}

// A full-width page in the student portal.
export function StudentPage({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`stu ${className}`}>{children}</div>;
}

// A page that couldn't load: the reason, Try again and a way out.
export function LoadFailed({ message, onRetry, backHref = "/student", backLabel = "Back to my courses" }: {
  message: string;
  onRetry?: () => void;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="stu-state card" role="alert">
      <span className="stu-state-icon is-danger" aria-hidden><AlertCircle size={22} /></span>
      <h1 className="stu-state-title">We couldn&rsquo;t load this page</h1>
      <p className="muted">{message}</p>
      <div className="stu-state-actions">
        {onRetry && <button type="button" className="button primary block" onClick={onRetry}>Try again</button>}
        <Link href={backHref} className="button secondary block">{backLabel}</Link>
      </div>
    </div>
  );
}

// A small coloured square for a course, using its theme colour.
export function CourseDot({ color }: { color: string }) {
  return <span className={`stu-course-dot theme-${color}`} aria-hidden />;
}
