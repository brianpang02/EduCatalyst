import { instructorReturnPath, studentReturnPath } from "@/lib/api";

// What differs between the student and instructor sign-in and registration pages.
export const portals = {
  student: {
    home: "/student",
    authApi: "/api/student/auth",
    loginPage: "/login",
    registerPage: "/register",
    returnPath: studentReturnPath,
    loginTitle: "Student sign in",
    loginHelp: "Sign in to see your courses and answer checkpoints.",
    identifierLabel: "Student ID or email",
    registerPrompt: "New to EduCatalyst?",
    registerTitle: "Create your student account",
    registerHelp: "Register once to enrol in courses and answer checkpoints.",
    otherPortal: { prompt: "Teaching a course?", label: "Instructor sign in", href: "/instructor/login" },
    panelText: "Answer each checkpoint on your phone, then see what to revisit.",
  },
  instructor: {
    home: "/instructor",
    authApi: "/api/instructor/auth",
    loginPage: "/instructor/login",
    registerPage: "/instructor/register",
    returnPath: instructorReturnPath,
    loginTitle: "Sign in to teach",
    loginHelp: "Welcome back. Pick up where your week left off.",
    identifierLabel: "Email",
    registerPrompt: "New instructor?",
    registerTitle: "Create your instructor account",
    registerHelp: "Register to create courses and share weekly checkpoints.",
    otherPortal: { prompt: "Are you a student?", label: "Student sign in", href: "/login" },
    panelText: "Draft questions from your slides, run them in the lecture and see where the class struggled.",
  },
} as const;

export type PortalRole = keyof typeof portals;
export type Portal = (typeof portals)[PortalRole];

// A short note above the form when the student was sent here from a link they opened.
export function returnNote(next: string): string | null {
  if (next.startsWith("/student/checkpoints/")) return "Sign in to answer this checkpoint. You'll go straight back to it.";
  if (next.startsWith("/student/enrol/")) return "Sign in to join this course. You'll go straight back to it.";
  return null;
}

// api() already turns network failures into a plain message, so the error's own text is shown.
export function authError(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}
