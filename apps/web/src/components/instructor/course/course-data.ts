"use client";

import useSWR from "swr";
import { api } from "@/lib/api";
import type {
  CheckpointResultsData,
  ClassInsightWeek,
  Course,
  CourseEnrolment,
  DocumentRun,
  InstructorInsightStatus,
  QuestionSetSummary,
  QuizSchedule,
} from "@/lib/types";
import type { WeekActionKind } from "@/lib/week-status";
import { useUploadQueue } from "../upload-queue";

export const courseBase = (courseId: string) => `/api/instructor/courses/${courseId}`;
export const coursePath = (courseId: string) => `/instructor/courses/${courseId}`;

const busy = (status: string | null | undefined) => status === "queued" || status === "running";

// Everything the course home and the week page read about a course. SWR shares each request,
// so the sidebar and the pages never fetch the same list twice.
export function useCourseData(courseId: string) {
  const base = courseBase(courseId);
  const course = useSWR<Course>(base, api);
  const ready = !!course.data;
  const documents = useSWR<DocumentRun[]>(ready ? `${base}/documents` : null, api, {
    refreshInterval: (data) => (data?.some((doc) => doc.status === "processing") ? 3000 : 0),
  });
  const sets = useSWR<QuestionSetSummary[]>(ready ? `${base}/question-sets` : null, api);
  const insights = useSWR<InstructorInsightStatus[]>(ready ? `${base}/insights/status` : null, api, {
    refreshInterval: (data) => (data?.some((row) => busy(row.status) || busy(row.class_status) || row.student_reviews?.running) ? 3000 : 0),
  });
  const enrolments = useSWR<CourseEnrolment[]>(ready ? `${base}/enrolments` : null, api);
  const schedules = useSWR<QuizSchedule[]>(ready ? `${base}/quiz-schedules` : null, api);
  const history = useSWR<ClassInsightWeek[]>(ready ? `${base}/history` : null, api);
  const { items } = useUploadQueue();
  const uploads = items.filter((item) => item.courseId === courseId);
  return { course, documents, sets, insights, enrolments, schedules, history, uploads };
}

// Live answer counts come from the results endpoint, since the set list carries none.
// Refreshed every 10 seconds while the checkpoint is live.
export function useCheckpointResults(courseId: string, set: QuestionSetSummary | undefined) {
  const shown = set && set.status !== "draft";
  return useSWR<CheckpointResultsData>(shown ? `${courseBase(courseId)}/question-sets/${set.id}/results` : null, api, {
    refreshInterval: set?.status === "published" ? 10000 : 0,
  });
}

// Where each week action goes. Insights actions open the insights page, which asks first.
export function weekActionHref(courseId: string, week: number, action: { kind: WeekActionKind; setId?: string }) {
  const base = coursePath(courseId);
  switch (action.kind) {
    case "add-lecture":
    case "open-materials":
      return `${base}/materials?week=${week}`;
    case "draft-questions":
      return `${base}/weeks/${week}/new`;
    case "review-draft":
    case "open-live":
      return `${base}/checkpoints/${action.setId}`;
    case "create-insights":
    case "recreate-insights":
    case "retry-insights":
      return `${base}/weeks/${week}/insights?create=1`;
    case "read-insights":
      return `${base}/weeks/${week}/insights`;
  }
}

// Actions that move the week forward are primary; reading and adding are quieter.
export const primaryActions: WeekActionKind[] = ["recreate-insights", "retry-insights", "open-live", "review-draft", "create-insights", "draft-questions"];

export const pendingSchedules = (schedules: QuizSchedule[] | undefined) =>
  (schedules ?? []).filter((schedule) => schedule.status === "scheduled" || schedule.status === "running" || schedule.status === "failed");

// "Mon 10 Nov, 09:00", for scheduled drafts.
export function formatRunAt(value: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

// "8 Nov", for dates within a course page.
export function shortDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(value));
}

// "2 min ago", "3 h ago", or the date when older than a day.
export function timeAgo(value: string, now = Date.now()) {
  const minutes = Math.round((now - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`;
  return shortDate(value);
}

export const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

export const kindLabel = (kind: string) => (kind ? kind[0].toUpperCase() + kind.slice(1) : "Other");
export { difficultyLabel, formatLabel } from "../questions/shared";

export const byCreated = (a: QuestionSetSummary, b: QuestionSetSummary) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
