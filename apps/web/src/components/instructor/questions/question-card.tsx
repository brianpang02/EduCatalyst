"use client";

import { useState } from "react";
import { CalendarDays, Check, FileText, Pencil, Plus, ShieldCheck, TriangleAlert, X } from "lucide-react";
import type { OptionAnalysis, Question } from "@/lib/types";
import { StatusChip } from "../../ui";
import { questionKind } from "../option-analysis";
import { Misconception, type MisconceptionReview } from "./misconception";
import { letter, provenance, wasChecked, type Provenance } from "./shared";
import { RichText } from "@/components/ui/rich-text";

export type CardReview = {
  included: boolean;
  onToggle: () => void;
  // Builds the review endpoint for one option's misconception.
  optionUrl: (index: number) => string;
  disabled: boolean;
  onEdit: () => void;
  onChanged: () => void | Promise<unknown>;
};

// One question as the instructor sees it: options with what the slide check found, the reason
// it's correct, and the misconception behind each wrong option. With review, the header holds
// Leave out or Include and the misconceptions can be edited, removed or restored.
export function QuestionCard({ question, number, rows, review, footer }: {
  question: Question;
  number: number;
  rows: OptionAnalysis[] | undefined;
  review?: CardReview;
  footer?: React.ReactNode;
}) {
  const leftOut = review && !review.included;
  const checked = wasChecked(question, rows);
  return (
    <article className={`qc card ${leftOut ? "is-left-out" : ""}`} aria-label={`Question ${number}`}>
      {leftOut && (
        <div className="qc-left-out">
          <span><X size={15} aria-hidden /> Left out · removed when you publish</span>
          <button type="button" className="button primary small" disabled={review.disabled} onClick={review.onToggle}>
            <Plus size={15} aria-hidden /> Include
          </button>
        </div>
      )}
      <div className="qc-inner">
        <header className="qc-head">
          <p className="qc-eyebrow">
            Question {number} · {questionKind(question.type)} · {question.concept}
          </p>
          {review && review.included && (
            <button type="button" className="button secondary small" disabled={review.disabled} onClick={review.onToggle}>
              <X size={15} aria-hidden /> Leave out
            </button>
          )}
        </header>
        <h3 className="qc-prompt"><RichText text={question.prompt} /></h3>
        <div className="qc-tags">
          {question.generation_origin === "reinforcement" ? (
            <StatusChip tone="primary" title="Drafted from an earlier week's class report">
              {revisitsLabel(question.reinforcement_weeks)}
            </StatusChip>
          ) : (
            <StatusChip tone="neutral" icon={<CalendarDays size={12} />} title="Drafted from this week's lecture">Current week</StatusChip>
          )}
          {question.edited ? (
            <StatusChip tone="neutral" icon={<Pencil size={12} />}>Edited by you · not re-checked by AI</StatusChip>
          ) : checked ? (
            <StatusChip tone="neutral" icon={<ShieldCheck size={12} />}>Checked by two AI checkers</StatusChip>
          ) : null}
        </div>
        <ol className="qc-options">
          {question.options.map((option, index) => {
            const correct = question.correct_indices.includes(index);
            const row = rows?.[index];
            const misconceptionReview: MisconceptionReview | undefined = review && {
              url: review.optionUrl(index),
              disabled: review.disabled,
              onEdit: review.onEdit,
              onChanged: review.onChanged,
            };
            return (
              <OptionRow
                key={index}
                index={index}
                text={option}
                correct={correct}
                proof={provenance(row, correct)}
              >
                {correct && question.type === "mcq" && (
                  <p className="qc-reason">
                    <strong>Why it’s correct</strong> <RichText text={question.explanation} />{" "}
                    <span className="muted">Students see this in their weekly insights.</span>
                  </p>
                )}
                {row && !(correct && question.type === "mcq") && <Misconception row={row} review={misconceptionReview} />}
              </OptionRow>
            );
          })}
        </ol>
        {question.type === "mrq" && (
          <div className="qc-shared">
            <strong>Why these are correct</strong> <RichText text={question.explanation} />{" "}
            <span className="muted">Students see this in their weekly insights.</span>
          </div>
        )}
        {leftOut && <p className="field-hint">Left out lives on this page only. It resets if you reload or open another checkpoint.</p>}
      </div>
      {footer && <footer className="qc-footer">{footer}</footer>}
    </article>
  );
}

function OptionRow({ index, text, correct, proof, children }: {
  index: number;
  text: string;
  correct: boolean;
  proof: Provenance;
  children: React.ReactNode;
}) {
  const [showQuote, setShowQuote] = useState(false);
  const quoted = proof && proof.kind !== "not-on-slides" ? proof : null;
  return (
    <li className={`qc-option ${correct ? "is-correct" : ""} ${proof?.kind === "not-on-slides" ? "is-unsourced" : ""}`}>
      <span className="qc-letter" aria-hidden>{letter(index)}</span>
      <div className="qc-option-main">
        <p className="qc-option-text">
          <span className="sr-only">Option {letter(index)}: </span>
          <RichText text={text} />
        </p>
        <div className="qc-badges">
          {correct && <StatusChip tone="success" icon={<Check size={12} strokeWidth={3} />}>Correct answer</StatusChip>}
          {quoted && (
            <button
              type="button"
              className={`qc-proof ${quoted.kind === "supports" ? "is-supports" : "is-says-wrong"}`}
              aria-expanded={showQuote}
              title={`${quoted.location ? quoted.location + ": " : ""}“${quoted.quote}”`}
              onClick={() => setShowQuote(!showQuote)}
            >
              {quoted.kind === "supports" ? <FileText size={13} aria-hidden /> : <Check size={13} strokeWidth={3} aria-hidden />}
              {quoted.kind === "supports" ? "From slides" : "Slides say this is wrong"}
              {quoted.page && <span className="qc-proof-page">· {quoted.page}</span>}
            </button>
          )}
          {proof?.kind === "not-on-slides" && (
            <StatusChip tone="warning" icon={<TriangleAlert size={12} />} title="The checker couldn't find this option in your lecture. Check it first.">
              Not on slides
            </StatusChip>
          )}
        </div>
        {quoted && showQuote && (
          <blockquote className="qc-quote">
            “{quoted.quote}”
            {quoted.location && <cite>{quoted.location}</cite>}
          </blockquote>
        )}
        {children}
      </div>
    </li>
  );
}

/** "Revisits Week 3" or "Revisits Weeks 2, 3" for a question drafted from earlier class reports. */
export function revisitsLabel(weeks: number[] | undefined) {
  if (!weeks?.length) return "Revisits an earlier week";
  return `Revisits Week${weeks.length > 1 ? "s" : ""} ${weeks.join(", ")}`;
}
