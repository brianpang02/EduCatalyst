// Works out the one status phrase and next action shown for a week (PLAN.md section 4).
// Pure functions only, so the course home, the week page and the student pages agree.
import type { DocumentRun, InstructorInsightStatus, QuestionSetSummary } from "./types";

export type WeekTone = "neutral" | "draft" | "live" | "closed" | "success" | "warning" | "danger" | "ai" | "primary";
export type WeekIcon = "circle" | "file" | "pencil" | "live" | "lock" | "check" | "refresh" | "alert" | "spinner";
export type WeekActionKind =
  | "recreate-insights"
  | "retry-insights"
  | "open-live"
  | "review-draft"
  | "create-insights"
  | "read-insights"
  | "draft-questions"
  | "open-materials"
  | "add-lecture";

export type WeekStatus = {
  key:
    | "insights-stale"
    | "insights-failed"
    | "live"
    | "draft"
    | "insights-writing"
    | "closed-no-insights"
    | "insights-ready"
    | "lecture-ready"
    | "lecture-reading"
    | "lecture-attention"
    | "empty";
  tone: WeekTone;
  icon: WeekIcon;
  phrase: string;
  action: { label: string; kind: WeekActionKind; setId?: string } | null;
  // Every checkpoint in the week, oldest first, as "Checkpoint 1 · Closed".
  checkpoints: { id: string; label: string; status: QuestionSetSummary["status"]; statusLabel: string }[];
};

// Sets may carry an answered count when the caller has one (from results or a future list field).
type WeekSet = QuestionSetSummary & { response_count?: number };
type WeekDocument = Pick<DocumentRun, "status" | "metadata">;
type WeekInsight = Pick<InstructorInsightStatus, "status" | "insight_status" | "class_status"> | null | undefined;

export type WeekStatusInput = {
  week: number;
  documents: WeekDocument[];
  sets: WeekSet[];
  insight?: WeekInsight;
  // How many students are enrolled, for "24 of 30 answered".
  enrolledCount?: number;
  // The week's percent correct, for "Insights ready · 74% correct". Only fetched when shown.
  percentCorrect?: number | null;
  // True while this browser is still uploading a lecture for the week.
  uploading?: boolean;
};

const setStatusLabel: Record<QuestionSetSummary["status"], string> = {
  draft: "Draft",
  published: "Live",
  closed: "Closed",
};

const busy = (value: string | null | undefined) => value === "queued" || value === "running";
const byCreated = (a: WeekSet, b: WeekSet) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function weekStatus(input: WeekStatusInput): WeekStatus {
  const { week, insight } = input;
  const sets = input.sets.filter((set) => set.week === week).sort(byCreated);
  const lectures = input.documents.filter((doc) => doc.metadata.week === week && doc.metadata.kind === "lecture");
  const checkpoints = sets.map((set, index) => ({
    id: set.id,
    label: `Checkpoint ${index + 1}`,
    status: set.status,
    statusLabel: setStatusLabel[set.status],
  }));
  const result = (status: Omit<WeekStatus, "checkpoints">): WeekStatus => ({ ...status, checkpoints });

  const classStatus = insight?.class_status ?? null;
  const studentStatus = insight?.insight_status ?? null;
  const jobStatus = insight?.status ?? null;
  const live = sets.filter((set) => set.status === "published");
  const drafts = sets.filter((set) => set.status === "draft");
  const closed = sets.filter((set) => set.status === "closed");
  const hasReport = classStatus !== null || studentStatus !== null || jobStatus !== null;

  if (classStatus === "stale" || studentStatus === "stale") {
    return result({ key: "insights-stale", tone: "warning", icon: "refresh", phrase: "Insights out of date", action: { label: "Recreate", kind: "recreate-insights" } });
  }
  // A failure only counts when nothing newer is being written for that part. A ready class
  // report wins over failed personal reviews: the week page says which reviews failed.
  const classFailed = classStatus === "failed";
  const studentsFailed = classStatus !== "completed" && !busy(jobStatus) && (jobStatus === "failed" || studentStatus === "failed");
  if (classFailed || studentsFailed) {
    return result({ key: "insights-failed", tone: "danger", icon: "alert", phrase: "Insights couldn't be created", action: { label: "Try again", kind: "retry-insights" } });
  }
  if (live.length > 0) {
    // With several live checkpoints, the newest one is the one being answered in class.
    const current = live[live.length - 1];
    const answered = current.response_count;
    const count = answered === undefined ? "" : input.enrolledCount === undefined ? ` · ${answered} answered` : ` · ${answered} of ${input.enrolledCount} answered`;
    return result({ key: "live", tone: "live", icon: "live", phrase: `Live${count}`, action: { label: "Open", kind: "open-live", setId: current.id } });
  }
  if (drafts.length > 0) {
    const current = drafts[drafts.length - 1];
    return result({
      key: "draft",
      tone: "draft",
      icon: "pencil",
      phrase: `Draft ready to review · ${plural(current.question_count, "question")}`,
      action: { label: "Review draft", kind: "review-draft", setId: current.id },
    });
  }
  if (busy(classStatus) || busy(jobStatus)) {
    return result({ key: "insights-writing", tone: "ai", icon: "spinner", phrase: "Creating insights…", action: null });
  }
  if (closed.length > 0 && !hasReport) {
    return result({ key: "closed-no-insights", tone: "closed", icon: "lock", phrase: "Closed · insights not created", action: { label: "Create insights", kind: "create-insights" } });
  }
  if (classStatus === "completed" || studentStatus === "completed" || jobStatus === "completed") {
    const percent = input.percentCorrect;
    const suffix = percent === undefined || percent === null ? "" : ` · ${Math.round(percent)}% correct`;
    return result({ key: "insights-ready", tone: "success", icon: "check", phrase: `Insights ready${suffix}`, action: { label: "Read insights", kind: "read-insights" } });
  }
  if (lectures.some((doc) => doc.status === "extracted")) {
    return result({ key: "lecture-ready", tone: "primary", icon: "file", phrase: "Lecture ready · no checkpoint yet", action: { label: "Draft questions", kind: "draft-questions" } });
  }
  if (input.uploading || lectures.some((doc) => doc.status === "processing")) {
    return result({ key: "lecture-reading", tone: "live", icon: "spinner", phrase: "Reading lecture…", action: null });
  }
  if (lectures.length > 0) {
    return result({ key: "lecture-attention", tone: "warning", icon: "alert", phrase: "Lecture needs attention", action: { label: "Open materials", kind: "open-materials" } });
  }
  return result({ key: "empty", tone: "neutral", icon: "circle", phrase: "No lecture yet", action: { label: "Add lecture", kind: "add-lecture" } });
}

// Weeks run from 1 to 52. Show the weeks that have materials or checkpoints, in increasing
// order, followed by the next empty week to add a lecture to. A new course shows Week 1.
export function weeksToShow(documents: Pick<DocumentRun, "metadata">[], sets: Pick<QuestionSetSummary, "week">[], maxWeek = 52): number[] {
  const used = new Set(
    [...documents.map((doc) => doc.metadata.week), ...sets.map((set) => set.week)].filter(
      (week): week is number => Number.isInteger(week) && week! >= 1 && week! <= maxWeek,
    ),
  );
  const latest = used.size ? Math.max(...used) : 0;
  if (latest < maxWeek) used.add(latest + 1);
  return [...used].sort((a, b) => a - b);
}
