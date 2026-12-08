import Link from "next/link";
import { Check, ChevronRight, ExternalLink, FileText, MessageSquareText, TriangleAlert } from "lucide-react";
import type { ClassInsightCard, ClassInsightNumbers, ClassInsightQuestion } from "@/lib/types";
import { AiDot, StatusChip } from "../../ui";
import { confidenceTitle, letter, percent, plural, resultsHref } from "../results/shared";
import { basisLabel, questionOrigin } from "./helpers";
import { RichText } from "@/components/ui/rich-text";

type Questions = Map<string, ClassInsightQuestion>;

// Claim, evidence, action. The action shows without expanding; the evidence sits behind "What this may mean".
export function InsightCard({ card, courseId, questions, sources, check = false }: {
  card: ClassInsightCard;
  courseId: string;
  questions: Questions;
  sources: ClassInsightNumbers["sources"];
  check?: boolean;
}) {
  const cardQuestions = card.question_ids.flatMap((id) => questions.get(id) ?? []);
  const notes = cardQuestions.flatMap((question) => question.notes).filter((note) => card.note_ids.includes(note.id));
  const places = card.source_ids.flatMap((id) => sources[id]?.location ?? []);
  return (
    <article className={`card ci-card ${check ? "is-check" : ""}`}>
      {check && (
        <p className="ci-card-flag"><TriangleAlert size={14} aria-hidden /> Possible question wording issue</p>
      )}
      <div className="ci-card-head">
        <h3><RichText text={card.title} /></h3>
        <StatusChip tone="ai" className="ci-basis">{basisLabel(card)}</StatusChip>
      </div>
      <div className="ci-card-meta">
        {cardQuestions.map((question) => (
          <Link key={question.id} href={resultsHref(courseId, question.set_id, question.set_position)} className="ci-qchip" title="Share of answers correct. Opens the results.">
            <b>Q{question.number}</b> {question.percent_correct === null ? "–" : `${question.percent_correct}%`}
            <ExternalLink size={12} aria-hidden />
          </Link>
        ))}
        {notes.length > 0 && (
          <span className="ci-meta-chip"><MessageSquareText size={13} aria-hidden /> {plural(notes.length, "note")}</span>
        )}
        <span className="ci-origin">{questionOrigin(cardQuestions)}</span>
      </div>
      {card.reason && <p className="ci-card-reason"><RichText text={card.reason} /></p>}
      {card.pick_up && (
        <div className="ci-pickup">
          <p className="ci-label">Worth covering in class</p>
          <p><RichText text={card.pick_up} /></p>
        </div>
      )}
      {places.length > 0 && (
        <p className="ci-covered"><FileText size={13} aria-hidden /> Covered in {places.join("; ")}</p>
      )}
      <details className="ci-more">
        <summary><ChevronRight size={15} aria-hidden /> What this may mean</summary>
        <div className="ci-more-body">
          <p><RichText text={card.reasoning} /></p>
          {cardQuestions.map((question) => (
            <CardQuestion key={question.id} card={card} question={question} courseId={courseId} />
          ))}
          {notes.length > 0 && (
            <ul className="ci-notes">
              {notes.map((note) => (
                <li key={note.id}><MessageSquareText size={14} aria-hidden /> <span>“{note.text}”</span></li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </article>
  );
}

function CardQuestion({ card, question, courseId }: {
  card: ClassInsightCard;
  question: ClassInsightQuestion;
  courseId: string;
}) {
  const focus = card.wrong_options
    .filter((ref) => ref.question_id === question.id)
    .map((ref) => ref.option_index);
  // Without a wrong option to focus on, the whole spread of answers is the evidence.
  const shown = question.options
    .map((option, index) => ({ ...option, index }))
    .filter((option) => focus.length === 0 || option.correct || focus.includes(option.index));
  return (
    <div className="ci-question">
      <p className="ci-question-prompt">
        <Link href={resultsHref(courseId, question.set_id, question.set_position)} className="ci-link">
          Q{question.number} <ExternalLink size={12} aria-hidden />
        </Link>{" "}
        <RichText text={question.prompt} />
      </p>
      {question.type === "mrq" && (
        <p className="rs-help">Students could choose more than one option. Correct means choosing exactly the correct options.</p>
      )}
      <ul className="ci-options">
        {shown.map((option) => (
          <li key={option.index} className={option.correct ? "is-correct" : ""}>
            <span className="ci-option-text">
              <b className={`ci-letter ${option.correct ? "is-correct" : ""}`}>{letter(option.index)}</b> <RichText text={option.text} />
              {option.correct && <span className="rs-answer-key"><Check size={13} aria-hidden /> Correct</span>}
              {option.correct && focus.includes(option.index) && !!option.missed_count && (
                <span className="rs-left-out"><TriangleAlert size={12} aria-hidden /> Left out by {option.missed_count}</span>
              )}
            </span>
            <span className={`ci-track ${option.correct ? "is-right" : "is-wrong"}`} title={confidenceTitle(option.confidence)}>
              <span style={{ width: `${question.answered ? (option.count * 100) / question.answered : 0}%` }} />
            </span>
            <span className="ci-count">{option.count} · {percent(option.count, question.answered)}%</span>
            {option.misconception && (
              <p className="ci-misconception">
                <span className="ci-misconception-label">
                  Possible misconception on {letter(option.index)} ·{" "}
                  {option.misconception.edited ? "Edited by you" : <><AiDot /> AI suggested</>}
                </span>
                <RichText text={option.misconception.statement} />
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
