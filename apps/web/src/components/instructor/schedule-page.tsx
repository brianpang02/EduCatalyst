"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { CalendarClock } from "lucide-react";
import { api } from "@/lib/api";
import type { QuestionSetSummary } from "@/lib/types";
import { EmptyState, ErrorNotice, PageHeader, SkeletonHeader, SkeletonRows } from "../ui";
import { ScheduleDialog, ScheduleList, useSchedules, type ScheduleStart } from "./quiz-scheduler";

// Reads the drafting page's settings from the link, keeping only values the form allows.
function linkedSettings(params: URLSearchParams): ScheduleStart {
  const start: ScheduleStart = {};
  const count = Number(params.get("count"));
  if (Number.isInteger(count) && count >= 1 && count <= 20) start.count = count;
  const difficulty = params.get("difficulty");
  if (difficulty === "easy" || difficulty === "medium" || difficulty === "hard") start.difficulty = difficulty;
  const format = params.get("format");
  if (format === "mixed" || format === "mcq" || format === "mrq") start.format = format;
  const focus = params.get("focus");
  if (focus) start.instructions = focus.slice(0, 4000);
  const [insightCount, insightQuestions] = (params.get("insights") ?? "").split(",").map(Number);
  if (Number.isInteger(insightCount) && insightCount >= 1 && Number.isInteger(insightQuestions) && insightQuestions >= 1) {
    Object.assign(start, { withInsights: true, insightCount, insightQuestions });
  }
  return start;
}

export function SchedulePage({ courseId }: { courseId: string }) {
  const setsKey = `/api/instructor/courses/${courseId}/question-sets`;
  const { data: sets, mutate: refreshSets } = useSWR<QuestionSetSummary[]>(setsKey, api);
  // A run that finishes adds a draft, so the checkpoint list (and the course home) refreshes too.
  const { data: schedules, error, isLoading, mutate } = useSchedules(courseId, () => void refreshSets());
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const linkedWeek = Number(params.get("week")) || null;
  const [open, setOpen] = useState(false);
  const [startWeek, setStartWeek] = useState<number | null>(null);
  const [start, setStart] = useState<ScheduleStart>({});

  // "Schedule weekly drafts" on the drafting page links here with ?week=N and that page's
  // settings: open with them.
  useEffect(() => {
    if (!linkedWeek) return;
    setStartWeek(linkedWeek);
    setStart(linkedSettings(new URLSearchParams(params.toString())));
    setOpen(true);
    router.replace(pathname, { scroll: false });
  }, [linkedWeek, params, router, pathname]);

  // Otherwise suggest the week after the last one with a checkpoint or a schedule.
  const latest = Math.max(0, ...(sets ?? []).map((set) => set.week), ...(schedules ?? []).map((row) => row.week));
  const suggested = startWeek ?? Math.min(latest + 1, 52);

  function openDialog() {
    setStartWeek(null);
    setStart({});
    setOpen(true);
  }

  return (
    <section className="page schedule-page">
      {isLoading ? (
        <>
          <SkeletonHeader label="Loading schedule" />
          <SkeletonRows rows={3} label="Loading schedule" />
        </>
      ) : (
        <>
          <PageHeader
            title="Schedule"
            meta={<span>Drafts made for you at a set time each week. You still review every draft before it goes live.</span>}
            actions={
              <button className="button primary" onClick={openDialog}>
                <CalendarClock size={17} aria-hidden />
                Schedule drafts
              </button>
            }
          />
          {error ? (
            <ErrorNotice message={error.message} onRetry={() => void mutate()} />
          ) : !schedules?.length ? (
            <EmptyState
              icon={<CalendarClock size={28} strokeWidth={1.5} />}
              title="Nothing scheduled"
              body="Choose a time each week, such as the morning after your lecture, and EduCatalyst drafts that week's checkpoint from its lecture materials."
              action={
                <button className="button primary" onClick={openDialog}>
                  Schedule drafts
                </button>
              }
            />
          ) : (
            <div className="card schedule-card">
              <ScheduleList courseId={courseId} schedules={schedules} sets={sets} onChanged={() => mutate()} />
              <p className="schedule-footnote">Upload each week’s lecture before its draft time. Scheduled and failed runs can be removed.</p>
            </div>
          )}
        </>
      )}
      {open && (
        <ScheduleDialog
          courseId={courseId}
          initialWeek={suggested}
          start={start}
          onClose={() => setOpen(false)}
          onSaved={(rows) => void mutate(rows)}
        />
      )}
    </section>
  );
}
