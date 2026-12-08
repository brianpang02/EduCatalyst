"use client";

import Link from "next/link";
import useSWR from "swr";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, TriangleAlert, Users } from "lucide-react";
import { api, formatDate } from "@/lib/api";
import type { ClassInsightNumbers, ClassInsightReport, Course, InstructorInsightStatus, QuestionSetSummary } from "@/lib/types";
import { AiDot, EmptyState, ErrorNotice, PageHeader, SkeletonBlock, SkeletonHeader, useToast } from "../ui";
import { CreateInsightsDialog } from "./insights/create-insights-dialog";
import { isGenerating } from "./insights/helpers";
import { InsightCard } from "./insights/insight-card";
import { QuestionsTable, ReinforcementPerformance, StudentSpread, WeekComparison } from "./insights/numbers";
import { ReportStatuses } from "./insights/report-statuses";
import { plural } from "./results/shared";
import { RichText } from "@/components/ui/rich-text";

export function WeekInsights({ courseId, week, create = false }: { courseId: string; week: number; create?: boolean }) {
  const coursePath = `/api/instructor/courses/${courseId}`;
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { data: course } = useSWR<Course>(coursePath, api);
  const { data, error, mutate } = useSWR<ClassInsightReport>(
    `${coursePath}/weeks/${week}/class-insights`,
    api,
    // Keeps checking while the report is being written, then stops.
    { refreshInterval: (latest) => (isGenerating(latest?.status) ? 5000 : 0) },
  );
  const { data: statuses, mutate: refreshStatuses } = useSWR<InstructorInsightStatus[]>(
    `${coursePath}/insights/status`,
    api,
    {
      refreshInterval: (rows) => {
        const row = rows?.find((item) => item.week === week);
        return isGenerating(row?.class_status) || isGenerating(row?.status) ? 3000 : 0;
      },
    },
  );
  const { data: sets, mutate: refreshSets } = useSWR<QuestionSetSummary[]>(`${coursePath}/question-sets`, api);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const autoOpened = useRef(false);

  const insight = statuses?.find((status) => status.week === week);
  const weekSets = (sets ?? []).filter((set) => set.week === week);
  const openCount = weekSets.filter((set) => set.status === "published").length;
  const canCreate = weekSets.some((set) => set.status !== "draft");
  const bothRunning = isGenerating(insight?.class_status) && isGenerating(insight?.status);

  // "Close week and create insights" on the results page arrives with ?create=1.
  useEffect(() => {
    if (!create || autoOpened.current || !sets || !statuses) return;
    autoOpened.current = true;
    if (canCreate) setDialogOpen(true);
    router.replace(pathname, { scroll: false });
  }, [create, sets, statuses, canCreate, router, pathname]);

  async function retry() {
    setRetrying(true);
    setRetryError("");
    try {
      await mutate(await api<ClassInsightReport>(`${coursePath}/weeks/${week}/class-insights/retry`, { method: "POST" }));
      toast("Trying again");
      await refreshStatuses();
    } catch (cause) {
      setRetryError(cause instanceof Error ? cause.message : "Couldn’t try again. Try once more in a moment.");
    } finally {
      setRetrying(false);
    }
  }

  const weekHref = `/instructor/courses/${courseId}/weeks/${week}`;
  if (!data) {
    return (
      <section className="page ci-page">
        {error
          ? <ErrorNotice message={error.message} onRetry={() => void mutate()} />
          : (
            <div className="rs-loading">
              <SkeletonHeader label="Loading insights" />
              <SkeletonBlock height={140} />
              <SkeletonBlock height={260} />
            </div>
          )}
      </section>
    );
  }

  const numbers = data.numbers;
  const generating = isGenerating(data.status);
  const generatedAt = data.generated_at ?? data.completed_at;
  const createLabel = data.status ? "Recreate" : "Create insights";
  const openDialog = () => setDialogOpen(true);
  const createButton = canCreate && (
    <button type="button" className="button secondary" disabled={bothRunning} onClick={openDialog}>
      {data.status ? <RefreshCw size={15} aria-hidden /> : <AiDot />} {createLabel}
    </button>
  );

  return (
    <section className="page ci-page">
      <PageHeader
        className="rs-header"
        back={{ href: weekHref, label: `Week ${week}` }}
        eyebrow={course ? `${course.code} · Insights` : "Insights"}
        title={`Week ${week} insights`}
        meta={numbers && (
          <>
            <span>{plural(numbers.checkpoint_count, "checkpoint")} · {plural(numbers.question_count, "question")}</span>
            <span>{numbers.responded_count} of {numbers.enrolled_count} responded</span>
            {numbers.percent_correct !== null && <span>{numbers.percent_correct}% correct</span>}
            {data.report && generatedAt && <span>Generated {formatDate(generatedAt)}</span>}
          </>
        )}
        actions={data.status !== null && createButton}
      />

      {/* With nothing made yet, the empty state below says it all. */}
      {(data.status !== null || insight?.insight_status || insight?.status) && <ReportStatuses insight={insight} />}

      {data.status === null && (
        <EmptyState
          title={`No insights for Week ${week} yet`}
          body={canCreate
            ? "Insights cover every checkpoint this week: a class report for you, and personal reviews for students if you choose."
            : <>Publish a checkpoint first. Insights are made from students’ answers. <Link href={weekHref} className="ci-link">Go to Week {week}</Link></>}
          action={canCreate && (
            <button type="button" className="button primary" onClick={openDialog}>
              <AiDot /> {openCount > 0 ? "Close week and create insights" : "Create insights"}
            </button>
          )}
        />
      )}

      {generating && (
        <div className="banner banner-info ci-banner" role="status">
          <LoaderCircle size={16} className="animate-spin" aria-hidden />
          <span>
            {data.report
              ? <><b>Writing a new report…</b> The current one stays until it’s ready. This page updates by itself.</>
              : <><b>Writing the Week {week} report…</b> This page updates by itself.</>}
          </span>
        </div>
      )}
      {generating && !data.report && <SkeletonBlock height={220} label="Writing the report" />}

      {data.status !== null && !(generating && !data.report) && (
        <>
          {data.status === "stale" && (
            <div className="banner banner-warning ci-banner" role="status">
              <RefreshCw size={16} aria-hidden />
              <span><b>Out of date.</b> A checkpoint changed after this report was made.</span>
              {canCreate && <button type="button" className="button secondary small" onClick={openDialog}>Recreate</button>}
            </div>
          )}
          {data.status === "failed" && (
            <div className="banner banner-danger ci-banner" role="alert">
              <TriangleAlert size={16} aria-hidden />
              <span>
                {data.report
                  ? `This report couldn’t be updated. Showing the previous version${generatedAt ? ` from ${formatDate(generatedAt)}` : ""}.`
                  : `The AI part of this report couldn’t be generated${numbers ? ", but the numbers below are complete" : ""}.`}
              </span>
              <button type="button" className="button secondary small" disabled={retrying} onClick={() => void retry()}>
                {retrying ? <LoaderCircle size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Try again
              </button>
            </div>
          )}
          {retryError && <ErrorNotice message={retryError} />}
          {numbers && (
            numbers.responded_count === 0
              ? (
                <EmptyState
                  icon={<Users size={20} />}
                  title="No responses this week"
                  body={`None of the ${numbers.enrolled_count} enrolled students submitted a checkpoint, so there’s nothing to report.`}
                />
              )
              : (
                <div className={generating ? "ci-dimmed" : ""} aria-busy={generating || undefined}>
                  <Report courseId={courseId} numbers={numbers} report={data.report ?? null} />
                </div>
              )
          )}
        </>
      )}

      {dialogOpen && (
        <CreateInsightsDialog
          courseId={courseId}
          week={week}
          insight={insight}
          openCount={openCount}
          onClose={() => setDialogOpen(false)}
          onStarted={() => Promise.all([mutate(), refreshStatuses(), refreshSets()])}
        />
      )}
    </section>
  );
}

function Report({ courseId, numbers, report }: {
  courseId: string;
  numbers: ClassInsightNumbers;
  report: ClassInsightReport["report"];
}) {
  const fewResponses = numbers.responded_count * 2 < numbers.enrolled_count;
  const questions = new Map(numbers.questions.map((question) => [question.id, question]));
  const cards = report?.cards ?? [];
  const struggles = cards.filter((card) => card.basis !== "question_wording");
  const worthChecking = cards.filter((card) => card.basis === "question_wording");

  return (
    <>
      {fewResponses && (
        <div className="banner banner-warning ci-banner" role="status">
          <TriangleAlert size={16} aria-hidden />
          <span>Only {numbers.responded_count} of {numbers.enrolled_count} students responded, so this may not represent the class.</span>
        </div>
      )}
      <div className="card rs-numbers">
        <div className="rs-tiles">
          <div>
            <p>Students who responded</p>
            <strong>{numbers.responded_count} of {numbers.enrolled_count}</strong>
            <span>
              {numbers.checkpoint_count > 1
                ? `${numbers.completed_all_count} did ${numbers.checkpoint_count === 2 ? "both" : `all ${numbers.checkpoint_count}`} checkpoints`
                : "enrolled students"}
            </span>
          </div>
          <div>
            <p>Answers correct</p>
            <strong>{numbers.percent_correct}%</strong>
            <span>across {plural(numbers.question_count, "question")}</span>
          </div>
          <div>
            <p>Questions under half correct</p>
            <strong>{numbers.questions_under_half} of {numbers.question_count}</strong>
            <span>{numbers.questions_under_half === 0 ? "none this week" : "listed under All questions"}</span>
          </div>
        </div>
        {report && (
          <div className="ci-summary">
            <p className="ci-label is-ai"><AiDot /> AI summary</p>
            <p><RichText text={report.summary} /></p>
          </div>
        )}
      </div>

      <div className="ci-layout">
        <div className="ci-main">
          {numbers.reinforcement_performance && numbers.reinforcement_performance.length > 0 && (
            <ReinforcementPerformance
              courseId={courseId}
              performance={numbers.reinforcement_performance}
              questions={questions}
              summary={report?.reinforcement_summary}
            />
          )}
          {report && (
            <section className="ci-section" aria-labelledby="ci-struggled-title">
              <h2 id="ci-struggled-title" className="ci-heading">Where students struggled</h2>
              {struggles.length === 0
                ? <p className="ci-nothing">Nothing stood out this week.</p>
                : struggles.map((card, index) => (
                  <InsightCard key={index} card={card} courseId={courseId} questions={questions} sources={numbers.sources} />
                ))}
            </section>
          )}
          {report && worthChecking.length > 0 && (
            <section className="ci-section" aria-labelledby="ci-checking-title">
              <h2 id="ci-checking-title" className="ci-heading">Worth checking</h2>
              {worthChecking.map((card, index) => (
                <InsightCard key={index} card={card} courseId={courseId} questions={questions} sources={numbers.sources} check />
              ))}
            </section>
          )}
          <QuestionsTable courseId={courseId} questions={numbers.questions} />
        </div>
        <aside className="ci-aside" aria-label="How this week compares">
          {numbers.history.length > 1 && <WeekComparison history={numbers.history} current={numbers.week} />}
          <StudentSpread numbers={numbers} />
        </aside>
      </div>
    </>
  );
}
