"use client";

import useSWR from "swr";
import { Info } from "lucide-react";
import { api, formatDate } from "@/lib/api";
import type { StudentAnsweredQuestionSetDetail } from "@/lib/types";
import { PageHeader, SkeletonBlock, SkeletonHeader } from "../ui";
import { LoadFailed, StudentPage, confidenceLabel, letter, useLoginRedirect } from "./shared";
import { RichText } from "@/components/ui/rich-text";

// What the student chose, how sure they were and their note. No right or wrong here:
// that comes with the personal review.
export function StudentAnsweredCheckpoint({ courseId, setId }: { courseId: string; setId: string }) {
  const { data, error, mutate, isValidating } = useSWR<StudentAnsweredQuestionSetDetail>(
    `/api/student/courses/${courseId}/answered-question-sets/${setId}`,
    api,
    { shouldRetryOnError: false },
  );
  const redirecting = useLoginRedirect(error, isValidating, `/student/courses/${courseId}/answered/${setId}`);
  const courseHref = `/student/courses/${courseId}`;
  if (redirecting) return null;
  if (!data) {
    return (
      <StudentPage>
        {error ? (
          <LoadFailed message={error.message} onRetry={() => void mutate()} backHref={courseHref} backLabel="Back to the course" />
        ) : (
          <>
            <SkeletonHeader label="Loading your answers" />
            <div className="stu-stack stu-section-gap"><SkeletonBlock height={150} /><SkeletonBlock height={150} /></div>
          </>
        )}
      </StudentPage>
    );
  }

  return (
    <StudentPage className="stu-narrow">
      <PageHeader
        back={{ href: courseHref, label: data.course.code }}
        eyebrow={`${data.course.code} · Week ${data.week}`}
        title="Your answers"
        meta={<span>Answered {formatDate(data.response_created_at)}</span>}
      />
      <ol className="stu-stack">
        {data.questions.map((question, index) => (
          <li className="stu-answer card" key={question.id}>
            <p className="stu-kicker">
              Q{index + 1} · {question.type === "mcq" ? "Choose one" : "Choose all that apply"} · {question.concept}
            </p>
            <h2 className="stu-answer-prompt"><RichText text={question.prompt} /></h2>
            <p className="stu-label">{question.selected_indices.length === 1 ? "Your answer" : "Your answers"}</p>
            <ul className="stu-answer-options">
              {question.selected_indices.map((selected) => (
                <li key={selected}>
                  <span className="stu-letter">{letter(selected)}</span>
                  <span><RichText text={question.options[selected]} /></span>
                </li>
              ))}
            </ul>
            <p className="stu-answer-meta"><span className="muted">How sure:</span> {confidenceLabel(question.confidence)}</p>
            {question.clarification && (
              <div className="stu-answer-note">
                <p className="stu-label">Your note</p>
                <p>{question.clarification}</p>
              </div>
            )}
          </li>
        ))}
      </ol>
      <p className="stu-footnote">
        <Info size={15} aria-hidden />
        Right answers appear in your personal review once your instructor creates it.
      </p>
    </StudentPage>
  );
}
