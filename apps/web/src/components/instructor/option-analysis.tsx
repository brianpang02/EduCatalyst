"use client";

import type { OptionAnalysis as OptionAnalysisRow, Question } from "@/lib/types";
import { RichText } from "@/components/ui/rich-text";

export function questionKind(type: Question["type"]) {
  return type === "mcq" ? "Choose one" : "Choose all that apply";
}

// Lecture text is Markdown, and quotes can keep its marks.
function plainQuote(quote: string) {
  return quote.replace(/[*`]/g, "").replace(/^\s*[-#]+\s+/gm, "").replace(/\s+/g, " ").trim();
}

// Sample rows and edited questions were never checked, so they show nothing.
function sourceText(row: OptionAnalysisRow) {
  if (row.source) {
    const quote = `“${plainQuote(row.source.quote)}”`;
    return row.source.location ? `${row.source.location}: ${quote}` : quote;
  }
  return row.source_checked ? "AI generated, not on the slides" : null;
}

function hasMisconception(row: OptionAnalysisRow) {
  return !!row.statement && row.review_status !== "rejected";
}

export function hasOptionDetails(row: OptionAnalysisRow | null | undefined, correctReason?: string) {
  return !!correctReason || (!!row && (!!row.why_wrong || !!sourceText(row) || hasMisconception(row)));
}

export function CorrectPanel({ text }: { text: string }) {
  return (
    <div className="correct-panel">
      <strong>Why these are correct</strong>
      <p><RichText text={text} /> <span className="analysis-hint">Students see this in their weekly insights.</span></p>
    </div>
  );
}

// The misconception behind a wrong option, read-only. Removed or empty ones stay hidden.
function Misconception({ row }: { row: OptionAnalysisRow }) {
  if (!hasMisconception(row)) return null;
  return (
    <div className="misconception-panel">
      <dl className="analysis-rows">
        <dt>Possible misconception</dt>
        <dd><RichText text={row.statement} /></dd>
        {row.reasoning && (
          <>
            <dt>{row.applies_when === "left_out" ? "Why they’d leave this out" : "Why they’d pick this"}</dt>
            <dd><RichText text={row.reasoning} /></dd>
          </>
        )}
      </dl>
      <div className="analysis-footer">
        <span>{row.review_status === "edited" ? "Edited by you" : "AI suggested"}</span>
      </div>
    </div>
  );
}

// What sits under an option in results: why it's right or wrong, its source, and any
// misconception behind it. Instructors only: students never see any of this except the explanation.
export function OptionDetails({ row, correctReason }: {
  row: OptionAnalysisRow | null | undefined;
  // Only for the correct option of a single-answer question, which never has a misconception.
  correctReason?: string;
}) {
  const source = row ? sourceText(row) : null;
  const facts = (correctReason || row?.why_wrong || source) && (
    <dl className="analysis-rows">
      {correctReason && (
        <>
          <dt>Why it’s correct</dt>
          <dd>{correctReason} <span className="analysis-hint">Students see this in their weekly insights.</span></dd>
        </>
      )}
      {row?.why_wrong && (
        <>
          <dt>Why it’s wrong</dt>
          <dd><RichText text={row.why_wrong} /></dd>
        </>
      )}
      {source && (
        <>
          <dt>Source</dt>
          <dd className="analysis-source">{source}</dd>
        </>
      )}
    </dl>
  );
  return (
    <div className="option-body">
      {facts}
      {row && !correctReason && <Misconception row={row} />}
    </div>
  );
}
