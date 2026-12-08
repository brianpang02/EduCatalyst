"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Info, Pencil, TriangleAlert } from "lucide-react";
import type { QuestionSet } from "@/lib/types";
import { useToast } from "../../ui";
import { QuestionCard, revisitsLabel } from "./question-card";
import { QuestionEditor } from "./question-editor";
import { PublishBar } from "./publish-bar";
import { StudentPreview } from "./student-preview";
import { hasNotOnSlides, plural, type CheckpointSet } from "./shared";

// Reviewing a draft: the question list with In/Out switches, one question at a time, the draft
// summary, and the publish bar. Left-out choices live only in this page until publishing.
export function DraftReview({ set, base, busy, onPublish, onRefresh, onSaved }: {
  set: CheckpointSet;
  base: string;
  busy: string;
  onPublish: (questionIds: string[]) => Promise<boolean>;
  onRefresh: () => Promise<unknown>;
  onSaved: (saved: QuestionSet) => Promise<void>;
}) {
  const toast = useToast();
  const [excluded, setExcluded] = useState<string[]>([]);
  const [current, setCurrent] = useState(0);
  const [editingQuestion, setEditingQuestion] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const questions = set.questions;
  const index = Math.min(current, Math.max(questions.length - 1, 0));
  const question = questions[index];
  const included = questions.filter((item) => !excluded.includes(item.id));
  // A question from another set doesn't count as a form being open here.
  const editing = questions.some((item) => item.id === editingQuestion);
  const disabled = !!busy;

  function toggle(id: string) {
    setExcluded((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]));
  }

  const notOnSlides = questions.flatMap((item, i) => (hasNotOnSlides(item, set.analysis[item.id]) ? [i] : []));
  const notOnSlidesCount = questions.reduce((sum, item) => {
    const rows = set.analysis[item.id];
    return sum + item.options.filter((_, i) => !rows?.[i]?.source && rows?.[i]?.source_checked).length;
  }, 0);
  const sampled = set.source_count > set.sources.length;
  const reinforcement = set.reinforcement_sources ?? [];
  const lectureFiles = [...new Set(set.sources.map((source) => source.filename))];

  if (!questions.length) {
    return <p className="muted">This draft has no questions. Delete it from More and draft again.</p>;
  }

  return (
    <>
      <div className="dr-layout">
        <nav className="card dr-list" aria-label="Questions in this draft">
          <div className="dr-list-head">
            <h2>Questions</h2>
            <span className="muted">{included.length} of {questions.length} in</span>
          </div>
          <ol>
            {questions.map((item, i) => {
              const isIn = !excluded.includes(item.id);
              return (
                <li key={item.id} className={`dr-item ${i === index ? "is-current" : ""} ${isIn ? "" : "is-out"}`}>
                  <button
                    type="button"
                    className="dr-item-open"
                    aria-current={i === index ? "true" : undefined}
                    disabled={editing && i !== index}
                    onClick={() => setCurrent(i)}
                  >
                    <span className="dr-item-num">Q{i + 1}</span>
                    <span className="dr-item-text">
                      <span className="dr-item-concept">{item.concept}</span>
                      {item.generation_origin === "reinforcement" && <span className="dr-item-sub">{revisitsLabel(item.reinforcement_weeks)}</span>}
                    </span>
                    {item.edited && <Pencil size={13} className="dr-mark" aria-label="Edited by you" />}
                    {notOnSlides.includes(i) && <span className="ai-dot dr-dot" role="img" aria-label="Has an option not on slides" />}
                  </button>
                  <button
                    type="button"
                    className={`dr-switch ${isIn ? "is-in" : ""}`}
                    aria-pressed={isIn}
                    aria-label={`Include question ${i + 1}`}
                    disabled={disabled}
                    onClick={() => toggle(item.id)}
                  >
                    {isIn ? <><Check size={13} strokeWidth={3} aria-hidden /> In</> : "Out"}
                  </button>
                </li>
              );
            })}
          </ol>
          <dl className="dr-legend">
            <div><dt><span className="dr-switch is-in is-static"><Check size={12} strokeWidth={3} aria-hidden /> In</span></dt><dd>Goes live when you publish</dd></div>
            <div><dt><span className="dr-switch is-static">Out</span></dt><dd>Removed when you publish</dd></div>
            <div><dt><Pencil size={13} aria-hidden /></dt><dd>Edited by you</dd></div>
            <div><dt><span className="ai-dot" aria-hidden /></dt><dd>Has an option not on slides</dd></div>
          </dl>
        </nav>

        <div className="dr-main">
          {question && editingQuestion === question.id ? (
            <div className="card qc-edit">
              <QuestionEditor
                question={question}
                number={index + 1}
                analysis={set.analysis[question.id]}
                action={`${base}/${set.id}/questions/${question.id}`}
                onCancel={() => setEditingQuestion("")}
                onSaved={async (saved) => {
                  await onSaved(saved);
                  setEditingQuestion("");
                  toast("Question saved");
                }}
              />
            </div>
          ) : question && (
            <QuestionCard
              key={question.id}
              question={question}
              number={index + 1}
              rows={set.analysis[question.id]}
              review={{
                included: !excluded.includes(question.id),
                onToggle: () => toggle(question.id),
                optionUrl: (option) => `${base}/${set.id}/questions/${question.id}/options/${option}/review`,
                disabled: disabled || editing,
                onEdit: () => setEditingQuestion(question.id),
                onChanged: onRefresh,
              }}
              footer={
                <>
                  <div className="qc-nav">
                    <button type="button" className="button secondary small" disabled={index === 0} onClick={() => setCurrent(index - 1)}>
                      <ChevronLeft size={15} aria-hidden /> {index > 0 && <span aria-hidden>Q{index}</span>}
                      <span className="sr-only">Previous question</span>
                    </button>
                    <button type="button" className="button secondary small" disabled={index >= questions.length - 1} onClick={() => setCurrent(index + 1)}>
                      {index < questions.length - 1 && <span aria-hidden>Q{index + 2}</span>} <ChevronRight size={15} aria-hidden />
                      <span className="sr-only">Next question</span>
                    </button>
                  </div>
                  <button type="button" className="button secondary small" disabled={disabled || editing} onClick={() => setEditingQuestion(question.id)}>
                    <Pencil size={15} aria-hidden /> Edit question
                  </button>
                </>
              }
            />
          )}
          <p className="field-hint dr-term">
            <Info size={13} aria-hidden /> A wrong option is written to catch one specific misconception.
          </p>
        </div>

        <aside className="dr-aside">
          <div className="card dr-summary">
            <h2>Draft summary</h2>
            <p>
              <span className="ai-dot" aria-hidden />{" "}
              {set.blocked_count > 0 ? `${questions.length} of ${questions.length + set.blocked_count} questions` : plural(questions.length, "question")} drafted
              {lectureFiles.length > 0 && <> from {lectureFiles.join(" and ")}</>}
            </p>
            {sampled && (
              <div className="banner banner-warning">
                <TriangleAlert size={16} aria-hidden />
                <span>
                  This draft uses {set.sources.length} excerpts sampled across {set.source_count} lecture chunks.
                  Check topic coverage before publishing.
                </span>
              </div>
            )}
            {(notOnSlides.length > 0 || set.blocked_count > 0) && (
              <div className="dr-worth">
                <h3>Worth a look</h3>
                {notOnSlides.length > 0 && (
                  <div className="dr-worth-row is-warning">
                    <TriangleAlert size={15} aria-hidden />
                    <span>{plural(notOnSlidesCount, "option")} not on slides</span>
                    <span className="dr-worth-links">
                      {notOnSlides.map((i) => (
                        <button key={i} type="button" disabled={editing} onClick={() => setCurrent(i)}>Q{i + 1}</button>
                      ))}
                    </span>
                  </div>
                )}
                {set.blocked_count > 0 && (
                  <div className="dr-worth-row">
                    <Info size={15} aria-hidden />
                    <span>{set.blocked_count} {set.blocked_count === 1 ? "concept" : "concepts"} didn’t pass the checks</span>
                  </div>
                )}
              </div>
            )}
            {reinforcement.length > 0 && (
              <div className="dr-note">
                <h3>Revisits earlier weeks</h3>
                {reinforcement.map((source) => (
                  <div key={source.week}>
                    <p>Week {source.week} class report</p>
                    {!!source.card_titles?.length && (
                      <ul>{source.card_titles.map((title) => <li key={title}>{title}</li>)}</ul>
                    )}
                  </div>
                ))}
              </div>
            )}
            {set.instructions && (
              <div className="dr-note">
                <h3>Focus you gave</h3>
                <p>“{set.instructions}”</p>
              </div>
            )}
          </div>
          <div className="card dr-terms">
            <h2>What the badges mean</h2>
            <p><strong>From slides</strong> means a slide backs this correct answer.</p>
            <p><strong>Slides say this is wrong</strong> means a slide confirms this wrong option is wrong. That’s what you want.</p>
            <p><strong>Not on slides</strong> means the checker couldn’t find this option in your lecture. Check it first.</p>
          </div>
        </aside>
      </div>

      <PublishBar
        questions={questions}
        excluded={excluded}
        editing={editing}
        busy={busy}
        onPreview={() => setPreviewing(true)}
        onPublish={() => void onPublish(included.map((item) => item.id))}
      />
      {previewing && <StudentPreview questions={included} onClose={() => setPreviewing(false)} />}
    </>
  );
}
