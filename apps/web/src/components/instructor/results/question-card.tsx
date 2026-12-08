import { Check, ChevronRight, Info, MessageSquareText, TriangleAlert, X } from "lucide-react";
import type { QuestionResult } from "@/lib/types";
import { CorrectPanel, hasOptionDetails, OptionDetails, questionKind } from "../option-analysis";
import { confidenceLabel, confidenceTitle, letter, levels, percent, plural } from "./shared";
import { RichText } from "@/components/ui/rich-text";

export function QuestionCard({ question, number, submitted }: {
  question: QuestionResult;
  number: number;
  submitted: number;
}) {
  const answered = question.right_count + question.wrong_count;
  return (
    <article className="card rs-question" id={`question-${number}`}>
      <div className="rs-question-top">
        <span className="rs-question-eyebrow">Question {number} · {questionKind(question.type)} · {question.concept}</span>
        <span className="rs-score">{question.right_count} of {answered} correct · {percent(question.right_count, answered)}%</span>
      </div>
      <h3 className="rs-prompt"><RichText text={question.prompt} /></h3>
      {question.type === "mrq" && (
        <p className="rs-help rs-mrq-note">
          <Info size={14} aria-hidden />
          <span>
            Students could choose more than one option, so the bars don&apos;t add up to 100%. Correct means
            choosing exactly the correct options.
          </span>
        </p>
      )}
      <ul className="rs-options">
        {question.options.map((option, index) => {
          const outcome = option.correct ? "right" : "wrong";
          const correctReason = question.type === "mcq" && option.correct ? question.explanation : undefined;
          return (
            <li key={index} className={`rs-option ${option.correct ? "is-correct" : ""}`}>
              <div className="rs-option-band">
                <span className="rs-option-text">
                  <b className="rs-letter">{letter(index)}</b> <RichText text={option.text} />
                  {option.correct && <span className="rs-answer-key"><Check size={13} aria-hidden /> Correct</span>}
                  {question.type === "mrq" && option.correct && !!option.missed_count && (
                    <span className="rs-left-out"><TriangleAlert size={12} aria-hidden /> Left out by {option.missed_count}</span>
                  )}
                </span>
                <span className="rs-bar" title={confidenceTitle(option.confidence)}>
                  {levels.map((level) => (
                    <span
                      key={level}
                      className={`rs-fill is-${outcome} is-${level}`}
                      style={{ width: `${percent(option.confidence[level], submitted)}%` }}
                    />
                  ))}
                </span>
                <span className="rs-count">
                  {option.count} <span>· {percent(option.count, submitted)}%</span>
                </span>
              </div>
              {hasOptionDetails(option.analysis, correctReason) && (
                <details className="rs-details">
                  <summary><ChevronRight size={14} aria-hidden /> Details</summary>
                  <OptionDetails row={option.analysis} correctReason={correctReason} />
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {question.type === "mrq" && <CorrectPanel text={question.explanation} />}
      {question.notes.length > 0 && (
        <details className="rs-notes">
          <summary>
            <ChevronRight size={15} aria-hidden className="rs-chevron" />
            <MessageSquareText size={15} aria-hidden /> {plural(question.notes.length, "student note")}
          </summary>
          <ul>
            {question.notes.map((note, index) => (
              <li key={index}>
                <span className="rs-note-meta">
                  {note.correct
                    ? <span className="is-right"><Check size={13} aria-hidden /> Correct</span>
                    : <span className="is-wrong"><X size={13} aria-hidden /> Wrong</span>}
                  {" "}· chose {note.selected_indices.map(letter).join(", ")} · {confidenceLabel[note.confidence]}
                </span>
                <p>{note.text}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
