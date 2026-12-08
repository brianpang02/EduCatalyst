"use client";

import useSWR from "swr";
import { useState } from "react";
import { BookOpen, Check, CheckCircle2, FileText, RefreshCw, Shuffle, X } from "lucide-react";
import { api, formatDate } from "@/lib/api";
import type { InsightItem, StudentInsightDetail, StudentInsightQuestion } from "@/lib/types";
import { AiDot, Dialog, EmptyState, PageHeader, Segmented, SkeletonBlock, SkeletonHeader } from "../ui";
import { LoadFailed, StudentPage, confidenceLabel, letter, useLoginRedirect } from "./shared";
import { RichText } from "@/components/ui/rich-text";

type Filter = "all" | "gap" | "misconception";
type Sources = NonNullable<StudentInsightDetail["insights"]["sources"]>;

const TYPE_LABEL = { gap: "Learning gap", misconception: "Misconception" } as const;
const TYPE_ICON = { gap: BookOpen, misconception: Shuffle } as const;

export function StudentInsightDetail({ courseId, week }: { courseId: string; week: number }) {
  const [selectedQuestion, setSelectedQuestion] = useState<StudentInsightQuestion | null>(null);
  const [typeFilter, setTypeFilter] = useState<Filter>("all");
  const { data, error, mutate, isValidating } = useSWR<StudentInsightDetail>(
    `/api/student/courses/${courseId}/insights/${week}`,
    api,
    { shouldRetryOnError: false },
  );
  const redirecting = useLoginRedirect(error, isValidating, `/student/courses/${courseId}/insights/${week}`);
  const courseHref = `/student/courses/${courseId}`;
  if (redirecting) return null;
  if (!data) {
    return (
      <StudentPage className="stu-narrow">
        {error ? (
          <LoadFailed message={error.message} onRetry={() => void mutate()} backHref={courseHref} backLabel="Back to the course" />
        ) : (
          <>
            <SkeletonHeader label="Loading your review" />
            <div className="stu-stack stu-section-gap"><SkeletonBlock height={120} /><SkeletonBlock height={200} /></div>
          </>
        )}
      </StudentPage>
    );
  }

  const insights = data.insights.insights;
  const gaps = insights.filter((insight) => insight.type === "gap");
  const misconceptions = insights.filter((insight) => insight.type === "misconception");
  const filtered = typeFilter === "all" ? insights : insights.filter((insight) => insight.type === typeFilter);
  const summary = data.insights.summary || "Review the concepts below to strengthen your understanding of this week’s material.";
  const reinforcementSummary = data.insights.reinforcement_summary;
  const failed = data.status === "failed";

  return (
    <StudentPage className="stu-narrow">
      <PageHeader
        back={{ href: courseHref, label: data.course.code }}
        eyebrow={`${data.course.code} · Week ${data.week}`}
        title={`Week ${data.week} review`}
        meta={<span className="stu-ai-line"><AiDot />Personalised for you from your answers and the lecture slides · {formatDate(data.generated_at)}</span>}
      />

      {data.status === "stale" && (
        <div className="banner banner-warning stu-gap">
          <RefreshCw size={16} aria-hidden />
          <span><strong>Out of date.</strong> This review is based on an earlier version of the checkpoint.</span>
        </div>
      )}
      {failed && (
        <div className="banner banner-danger stu-gap">
          <X size={16} aria-hidden />
          <span><strong>Couldn&rsquo;t be created.</strong> Your instructor can try again.</span>
        </div>
      )}

      {(insights.length > 0 || data.insights.summary) && (
        <section className="stu-summary" aria-labelledby="review-summary">
          <h2 id="review-summary" className="sr-only">This week&rsquo;s review</h2>
          <p className="stu-summary-text"><RichText text={summary} /></p>
          {reinforcementSummary && (
            <div className="stu-reinforcement">
              <p className="stu-label">Reinforcement check</p>
              <h3>How you did on reinforcement learning questions</h3>
              <p><RichText text={reinforcementSummary} /></p>
            </div>
          )}
          {insights.length > 0 && (
            <div className="stu-tally">
              <TallyCard type="gap" items={gaps} />
              <TallyCard type="misconception" items={misconceptions} />
            </div>
          )}
        </section>
      )}

      {insights.length > 0 && (
        <div className="stu-filters">
          <Segmented
            label="Filter by type"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: "all", label: "All" },
              { value: "gap", label: "Learning gaps" },
              { value: "misconception", label: "Misconceptions" },
            ]}
          />
        </div>
      )}

      <div className="stu-stack">
        {insights.length === 0 ? (
          !failed && (
            <EmptyState
              icon={<CheckCircle2 size={22} />}
              title="Nothing to work on this week"
              body="No learning gaps or misconceptions were found in your answers."
            />
          )
        ) : filtered.length === 0 ? (
          <EmptyState headingLevel={3} title="Nothing matches this filter" />
        ) : filtered.map((insight, index) => (
          <InsightCard
            key={`${insight.concept}-${index}`}
            insight={insight}
            questions={data.questions}
            sources={data.insights.sources ?? []}
            onSelectQuestion={setSelectedQuestion}
          />
        ))}
      </div>

      {selectedQuestion && (
        <Dialog title={selectedQuestion.concept} onClose={() => setSelectedQuestion(null)} wide>
          <div className="form-body stu-question-sheet">
            <p className="stu-question-sheet-prompt"><RichText text={selectedQuestion.prompt} /></p>
            <div>
              <p className="stu-label">Your answer · {confidenceLabel(selectedQuestion.confidence)}</p>
              <AnswerList question={selectedQuestion} indices={selectedQuestion.selected_indices} markIncorrect />
            </div>
            <div>
              <p className="stu-label">Correct answer</p>
              <AnswerList question={selectedQuestion} indices={selectedQuestion.correct_indices} />
            </div>
            {selectedQuestion.clarification && (
              <div>
                <p className="stu-label">Your note</p>
                <p>{selectedQuestion.clarification}</p>
              </div>
            )}
            <div>
              <p className="stu-label">Explanation</p>
              <p><RichText text={selectedQuestion.explanation} /></p>
            </div>
          </div>
        </Dialog>
      )}
    </StudentPage>
  );
}

function TallyCard({ type, items }: { type: InsightItem["type"]; items: InsightItem[] }) {
  const Icon = TYPE_ICON[type];
  return (
    <div className={`stu-tally-card is-${type}`}>
      <Icon size={18} aria-hidden />
      <strong>{items.length}</strong>
      <span className="stu-tally-label">{type === "gap" ? "Learning gaps" : "Misconceptions"}</span>
      {items.length > 0 && (
        <ul>
          {items.map((insight, index) => <li key={`${insight.concept}-${index}`}>{insight.concept}</li>)}
        </ul>
      )}
    </div>
  );
}

function AnswerList({ question, indices, markIncorrect }: {
  question: StudentInsightQuestion;
  indices: number[];
  markIncorrect?: boolean;
}) {
  if (indices.length === 0) return <p className="muted">No answer recorded</p>;
  return (
    <ul className="stu-sheet-answers">
      {indices.map((index) => {
        const incorrect = markIncorrect && !question.correct_indices.includes(index);
        return (
          <li key={index} className={incorrect ? "is-wrong" : "is-right"}>
            <span className="stu-sheet-mark" aria-label={incorrect ? "Incorrect" : "Correct"}>
              {incorrect ? <X size={14} strokeWidth={3} /> : <Check size={14} strokeWidth={3} />}
            </span>
            <span>{letter(index)} · {question.options[index] != null ? <RichText text={question.options[index]} /> : `Option ${index + 1}`}</span>
          </li>
        );
      })}
    </ul>
  );
}

function InsightCard({ insight, questions, sources, onSelectQuestion }: {
  insight: InsightItem;
  questions: StudentInsightQuestion[];
  sources: Sources;
  onSelectQuestion: (question: StudentInsightQuestion) => void;
}) {
  const Icon = TYPE_ICON[insight.type];
  const related = insight.source_questions
    .map((questionId) => questions.find((question) => question.id === questionId))
    .filter((question): question is StudentInsightQuestion => Boolean(question));

  return (
    <article className={`stu-insight card is-${insight.type}`}>
      <span className={`stu-type is-${insight.type}`}><Icon size={13} aria-hidden />{TYPE_LABEL[insight.type]}</span>
      <h2>{insight.concept}</h2>
      <p className="stu-insight-text"><RichText text={insight.explanation} /></p>
      {sources.filter((source) => insight.source_ids.includes(source.id)).map((source) => {
        const pages = [...new Set(source.references.map(({ locator }) => locator.page_label ?? locator.page).filter((page) => page != null))];
        return (
          <details key={source.id} className="stu-source">
            <summary>
              <FileText size={14} aria-hidden />
              <span>{source.filename}{pages.length > 0 ? ` · p. ${pages.join(", ")}` : ""}</span>
            </summary>
            <RichText text={source.text} block />
          </details>
        );
      })}
      {related.length > 0 && (
        <div className="stu-related">
          <p className="stu-label">From your answers</p>
          <div className="stu-related-list">
            {related.map((question) => (
              <button type="button" className="stu-related-button" key={question.id} onClick={() => onSelectQuestion(question)}>
                {question.concept}
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
