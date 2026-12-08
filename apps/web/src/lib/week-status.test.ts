import { describe, expect, it } from "vitest";
import type { DocumentRun, InstructorInsightStatus, QuestionSetSummary } from "./types";
import { weekStatus, weeksToShow, type WeekStatusInput } from "./week-status";

let counter = 0;
function doc(week: number | null, status: DocumentRun["status"] = "extracted", kind = "lecture"): DocumentRun {
  counter += 1;
  return {
    id: `run${counter}`,
    document_id: `doc${counter}`,
    filename: `Lecture ${week}.pdf`,
    created_at: "2026-11-01T00:00:00Z",
    revision: 1,
    status,
    metadata: { title: `Lecture ${week}`, kind, week },
    size_bytes: 1000,
    error: null,
  };
}
function set(week: number, status: QuestionSetSummary["status"], extra: Partial<QuestionSetSummary & { response_count: number }> = {}) {
  counter += 1;
  return {
    id: `set${counter}`,
    week,
    difficulty: "medium" as const,
    format: "mixed" as const,
    status,
    question_count: 5,
    created_at: `2026-11-0${Math.min(counter % 9, 9) || 1}T10:00:00Z`,
    ...extra,
  };
}
function insight(parts: Partial<InstructorInsightStatus>): InstructorInsightStatus {
  return { week: 6, status: null, error: null, insight_status: null, generated_at: null, class_status: null, class_completed_at: null, ...parts };
}
const run = (input: Partial<WeekStatusInput>) => weekStatus({ week: 6, documents: [], sets: [], ...input });

describe("weekStatus rules, in order", () => {
  it("shows an empty week as no lecture yet", () => {
    const status = run({});
    expect(status).toMatchObject({ key: "empty", phrase: "No lecture yet", tone: "neutral", icon: "circle", action: { label: "Add lecture", kind: "add-lecture" } });
    expect(status.checkpoints).toEqual([]);
  });

  it("ignores materials and checkpoints from other weeks", () => {
    const status = run({ documents: [doc(5)], sets: [set(7, "published")] });
    expect(status.key).toBe("empty");
  });

  it("offers drafting when a lecture is ready", () => {
    expect(run({ documents: [doc(6)] })).toMatchObject({ key: "lecture-ready", phrase: "Lecture ready · no checkpoint yet", action: { label: "Draft questions", kind: "draft-questions" } });
  });

  it("only counts lecture files, because drafting only reads lectures", () => {
    expect(run({ documents: [doc(6, "extracted", "tutorial")] }).key).toBe("empty");
  });

  it("prefers a ready lecture over one still being read", () => {
    expect(run({ documents: [doc(6, "processing"), doc(6)] }).key).toBe("lecture-ready");
  });

  it("shows reading while a lecture is processing or uploading", () => {
    expect(run({ documents: [doc(6, "processing")] })).toMatchObject({ key: "lecture-reading", phrase: "Reading lecture…", action: null });
    expect(run({ uploading: true })).toMatchObject({ key: "lecture-reading", action: null });
    expect(run({ documents: [doc(6, "failed")], uploading: true }).key).toBe("lecture-reading");
  });

  it("asks for attention when lectures only failed or need review", () => {
    for (const status of ["failed", "needs_review"] as const) {
      expect(run({ documents: [doc(6, status)] })).toMatchObject({ key: "lecture-attention", phrase: "Lecture needs attention", tone: "warning", action: { label: "Open materials", kind: "open-materials" } });
    }
    expect(run({ documents: [doc(6, "failed"), doc(6, "needs_review")] }).key).toBe("lecture-attention");
  });

  it("shows a draft with its question count and links to it", () => {
    const draft = set(6, "draft", { question_count: 4 });
    expect(run({ documents: [doc(6)], sets: [draft] })).toMatchObject({ key: "draft", phrase: "Draft ready to review · 4 questions", action: { label: "Review draft", kind: "review-draft", setId: draft.id } });
    expect(run({ sets: [set(6, "draft", { question_count: 1 })] }).phrase).toBe("Draft ready to review · 1 question");
  });

  it("shows live with answered counts when known", () => {
    const live = set(6, "published", { response_count: 24 });
    expect(run({ sets: [live], enrolledCount: 30 })).toMatchObject({ key: "live", phrase: "Live · 24 of 30 answered", tone: "live", action: { label: "Open", kind: "open-live", setId: live.id } });
    expect(run({ sets: [live] }).phrase).toBe("Live · 24 answered");
    expect(run({ sets: [set(6, "published")], enrolledCount: 30 }).phrase).toBe("Live");
  });

  it("puts live ahead of a draft in the same week", () => {
    expect(run({ sets: [set(6, "draft"), set(6, "published")] }).key).toBe("live");
  });

  it("asks to create insights when a checkpoint is closed with no report", () => {
    expect(run({ documents: [doc(6)], sets: [set(6, "closed")] })).toMatchObject({ key: "closed-no-insights", phrase: "Closed · insights not created", tone: "closed", icon: "lock", action: { label: "Create insights", kind: "create-insights" } });
    expect(run({ sets: [set(6, "closed")], insight: insight({}) }).key).toBe("closed-no-insights");
  });

  it("shows insights being written with no action", () => {
    for (const parts of [{ class_status: "queued" }, { class_status: "running" }, { status: "queued" }, { status: "running" }] as const) {
      expect(run({ sets: [set(6, "closed")], insight: insight(parts) })).toMatchObject({ key: "insights-writing", phrase: "Creating insights…", tone: "ai", action: null });
    }
  });

  it("shows ready insights with the percent correct when it is known", () => {
    const ready = insight({ class_status: "completed" });
    expect(run({ sets: [set(6, "closed")], insight: ready, percentCorrect: 73.6 })).toMatchObject({ key: "insights-ready", phrase: "Insights ready · 74% correct", tone: "success", action: { label: "Read insights", kind: "read-insights" } });
    expect(run({ sets: [set(6, "closed")], insight: ready }).phrase).toBe("Insights ready");
    expect(run({ sets: [set(6, "closed")], insight: ready, percentCorrect: null }).phrase).toBe("Insights ready");
    expect(run({ sets: [set(6, "closed")], insight: insight({ insight_status: "completed", status: "completed" }) }).key).toBe("insights-ready");
  });

  it("shows failed insights with try again", () => {
    expect(run({ sets: [set(6, "closed")], insight: insight({ class_status: "failed" }) })).toMatchObject({ key: "insights-failed", phrase: "Insights couldn't be created", tone: "danger", action: { label: "Try again", kind: "retry-insights" } });
    expect(run({ sets: [set(6, "closed")], insight: insight({ status: "failed" }) }).key).toBe("insights-failed");
    expect(run({ sets: [set(6, "closed")], insight: insight({ insight_status: "failed" }) }).key).toBe("insights-failed");
  });

  it("lets a ready class report win over failed personal reviews", () => {
    expect(run({ sets: [set(6, "closed")], insight: insight({ class_status: "completed", insight_status: "failed", status: "failed" }) }).key).toBe("insights-ready");
  });

  it("does not show failed while a new attempt at personal reviews is running", () => {
    expect(run({ sets: [set(6, "closed")], insight: insight({ insight_status: "failed", status: "running" }) }).key).toBe("insights-writing");
  });

  it("shows out of date first, even over live and failed", () => {
    const stale = insight({ class_status: "stale", status: "failed" });
    expect(run({ sets: [set(6, "closed"), set(6, "published")], insight: stale })).toMatchObject({ key: "insights-stale", phrase: "Insights out of date", tone: "warning", icon: "refresh", action: { label: "Recreate", kind: "recreate-insights" } });
    expect(run({ sets: [set(6, "closed")], insight: insight({ insight_status: "stale" }) }).key).toBe("insights-stale");
  });

  it("puts a failed report ahead of a live checkpoint", () => {
    expect(run({ sets: [set(6, "closed"), set(6, "published")], insight: insight({ class_status: "failed" }) }).key).toBe("insights-failed");
  });

  it("puts a draft ahead of insights being written", () => {
    expect(run({ sets: [set(6, "closed"), set(6, "draft")], insight: insight({ class_status: "running" }) }).key).toBe("draft");
  });

  it("puts a closed checkpoint with no report ahead of a ready lecture", () => {
    expect(run({ documents: [doc(6)], sets: [set(6, "closed")] }).key).toBe("closed-no-insights");
  });
});

describe("weekStatus with several checkpoints", () => {
  it("lists every checkpoint oldest first with its status", () => {
    const first = set(6, "closed", { created_at: "2026-11-01T09:00:00Z" });
    const second = set(6, "published", { created_at: "2026-11-03T09:00:00Z" });
    const third = set(6, "draft", { created_at: "2026-11-05T09:00:00Z" });
    const status = run({ sets: [third, first, second, set(5, "closed")] });
    expect(status.checkpoints).toEqual([
      { id: first.id, label: "Checkpoint 1", status: "closed", statusLabel: "Closed" },
      { id: second.id, label: "Checkpoint 2", status: "published", statusLabel: "Live" },
      { id: third.id, label: "Checkpoint 3", status: "draft", statusLabel: "Draft" },
    ]);
    expect(status.action).toMatchObject({ kind: "open-live", setId: second.id });
  });

  it("opens the newest live checkpoint when two are live", () => {
    const older = set(6, "published", { created_at: "2026-11-01T09:00:00Z", response_count: 30 });
    const newer = set(6, "published", { created_at: "2026-11-02T09:00:00Z", response_count: 3 });
    const status = run({ sets: [newer, older], enrolledCount: 30 });
    expect(status.action?.setId).toBe(newer.id);
    expect(status.phrase).toBe("Live · 3 of 30 answered");
  });

  it("reviews the newest draft when two are drafts", () => {
    const older = set(6, "draft", { created_at: "2026-11-01T09:00:00Z", question_count: 3 });
    const newer = set(6, "draft", { created_at: "2026-11-02T09:00:00Z", question_count: 8 });
    const status = run({ sets: [older, newer] });
    expect(status.action?.setId).toBe(newer.id);
    expect(status.phrase).toBe("Draft ready to review · 8 questions");
  });

  it("treats closed checkpoints alongside a ready report as ready", () => {
    expect(run({ sets: [set(6, "closed"), set(6, "closed")], insight: insight({ class_status: "completed" }) }).key).toBe("insights-ready");
  });
});

describe("weeksToShow", () => {
  it("shows Week 1 for a new course", () => {
    expect(weeksToShow([], [])).toEqual([1]);
  });

  it("lists used weeks in increasing order plus the next empty week", () => {
    expect(weeksToShow([doc(3), doc(1), doc(1)], [set(2, "closed"), set(6, "published")])).toEqual([1, 2, 3, 6, 7]);
  });

  it("ignores materials without a week and out-of-range weeks", () => {
    expect(weeksToShow([doc(null), doc(0), doc(60)], [set(4, "draft")])).toEqual([4, 5]);
  });

  it("stops at week 52", () => {
    expect(weeksToShow([doc(52)], [])).toEqual([52]);
    expect(weeksToShow([doc(51)], [])).toEqual([51, 52]);
  });

  it("counts any material type, not just lectures", () => {
    expect(weeksToShow([doc(2, "failed", "tutorial")], [])).toEqual([2, 3]);
  });
});
