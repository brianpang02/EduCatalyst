"use client";

import { useState } from "react";
import { Eye, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import type { OptionAnalysis, Question, QuestionSet } from "@/lib/types";
import { ErrorNotice } from "../../ui";
import { letter } from "./shared";

type OptionNotes = { whyWrong: string; statement: string; reasoning: string };
// otherSide holds what was written for the option's other side, so switching back loses nothing.
type OptionDraft = OptionNotes & { text: string; correct: boolean; otherSide: OptionNotes };

function switchSide(option: OptionDraft, correct: boolean): OptionDraft {
  if (option.correct === correct) return option;
  const { text, otherSide, ...notes } = option;
  return { text, correct, ...otherSide, otherSide: { whyWrong: notes.whyWrong, statement: notes.statement, reasoning: notes.reasoning } };
}

function StudentsSee() {
  return (
    <span className="qe-sees">
      <Eye size={13} aria-hidden /> Students see this
    </span>
  );
}

// Edits one question in place. The saved question is final: it isn't checked by AI again.
export function QuestionEditor({ question, number, analysis, action, onCancel, onSaved }: {
  question: Question;
  number: number;
  analysis: OptionAnalysis[] | undefined;
  action: string;
  onCancel: () => void;
  onSaved: (saved: QuestionSet) => Promise<void>;
}) {
  const [concept, setConcept] = useState(question.concept);
  const [prompt, setPrompt] = useState(question.prompt);
  const [options, setOptions] = useState<OptionDraft[]>(() => question.options.map((text, index) => {
    const row = analysis?.[index];
    // A removed idea starts blank. Typing a new one replaces it.
    const kept = row && row.review_status !== "rejected";
    return {
      text,
      correct: question.correct_indices.includes(index),
      whyWrong: row?.why_wrong ?? "",
      statement: kept ? row.statement ?? "" : "",
      reasoning: kept ? row.reasoning ?? "" : "",
      otherSide: { whyWrong: "", statement: "", reasoning: "" },
    };
  }));
  const [explanation, setExplanation] = useState(question.explanation);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const single = question.type === "mcq";
  const hasNotes = analysis?.length === 4;

  function update(index: number, change: Partial<OptionDraft>) {
    setOptions((current) => current.map((option, i) => (i === index ? { ...option, ...change } : option)));
  }

  function mark(index: number, correct: boolean) {
    setOptions((current) => current.map((option, i) => {
      if (i === index) return switchSide(option, correct);
      return single && correct ? switchSide(option, false) : option;
    }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSaved(await api<QuestionSet>(action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concept,
          prompt,
          options: options.map((option) => option.text),
          correct_indices: options.flatMap((option, index) => (option.correct ? [index] : [])),
          explanation,
          option_notes: hasNotes
            ? options.map((option) => ({
              why_wrong: option.whyWrong,
              statement: option.statement,
              reasoning: option.reasoning,
            }))
            : null,
        }),
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t save this question. Try again.");
      setSaving(false);
    }
  }

  const reasonField = (label: string) => (
    <label className="field">
      <span>{label} <StudentsSee /></span>
      <textarea rows={3} maxLength={1500} required value={explanation} onChange={(event) => setExplanation(event.target.value)} disabled={saving} />
      <span className="field-hint">Students see this in their weekly insights.</span>
    </label>
  );

  return (
    <form className="qe" onSubmit={(event) => void save(event)}>
      <div className="qe-head">
        <h2>Editing question {number}</h2>
        <span className="muted">Publish waits until you save</span>
      </div>
      <div className="banner banner-warning">
        <TriangleAlert size={17} aria-hidden />
        <span>
          Your edits are final and won’t be checked by AI. Changing the question, options or answers
          clears this question’s slide quotes.
        </span>
      </div>
      <label className="field">
        Concept
        <input maxLength={200} required value={concept} onChange={(event) => setConcept(event.target.value)} disabled={saving} />
      </label>
      <label className="field">
        <span>Question <StudentsSee /></span>
        <textarea rows={3} maxLength={1500} required value={prompt} onChange={(event) => setPrompt(event.target.value)} disabled={saving} />
      </label>
      {options.map((option, index) => {
        const name = letter(index);
        return (
          <fieldset className={`qe-option ${option.correct ? "is-correct" : ""}`} key={index}>
            <legend className="sr-only">Option {name}</legend>
            <div className="qe-option-top">
              <span className="qc-letter">{name}</span>
              <input
                aria-label={`Option ${name}`}
                maxLength={800}
                required
                value={option.text}
                disabled={saving}
                onChange={(event) => update(index, { text: event.target.value })}
              />
              <label className="qe-correct">
                <input
                  type={single ? "radio" : "checkbox"}
                  name={`correct-${question.id}`}
                  checked={option.correct}
                  disabled={saving}
                  onChange={(event) => mark(index, event.target.checked)}
                />
                Correct answer
              </label>
            </div>
            <div className="qe-option-body">
              {single && option.correct && reasonField("Why it’s correct")}
              {hasNotes && !option.correct && (
                <label className="field">
                  Why it’s wrong
                  <textarea rows={2} maxLength={800} value={option.whyWrong} onChange={(event) => update(index, { whyWrong: event.target.value })} disabled={saving} />
                </label>
              )}
              {hasNotes && !(single && option.correct) && (
                <div className="qe-misconception">
                  <label className="field">
                    <span>Possible misconception <span className="muted qe-only">instructor only</span></span>
                    <textarea rows={2} maxLength={500} value={option.statement} onChange={(event) => update(index, { statement: event.target.value })} placeholder="Believes that…" disabled={saving} />
                  </label>
                  <label className="field">
                    <span>{option.correct ? "Why they’d leave this out" : "Why they’d pick this"} <span className="muted qe-only">optional</span></span>
                    <textarea rows={2} maxLength={800} value={option.reasoning} onChange={(event) => update(index, { reasoning: event.target.value })} disabled={saving} />
                  </label>
                </div>
              )}
            </div>
          </fieldset>
        );
      })}
      {!single && <div className="qe-shared">{reasonField("Why these are correct")}</div>}
      {error && <ErrorNotice message={error} />}
      <div className="qe-actions">
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>Cancel</button>
        <button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save question"}</button>
      </div>
    </form>
  );
}
