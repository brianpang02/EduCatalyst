"use client";

import Link from "next/link";
import useSWR from "swr";
import { useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, ChevronRight, Link2Off, Lock, LoaderCircle, Plus, TriangleAlert, UserRoundX, X } from "lucide-react";
import { api, formatDateTime } from "@/lib/api";
import type { Student, StudentQuestion, StudentQuestionSet } from "@/lib/types";
import { AiDot, Skeleton, StudentHeader } from "../ui";
import { draftKey, writeDraft } from "./saved-answers";
import { CONFIDENCE, LoadFailed, confidenceLabel, letter, shortDate, useLoginRedirect } from "./shared";
import { RichText } from "@/components/ui/rich-text";

type Answer = { selected_indices: number[]; confidence: string; clarification: string };
const emptyAnswer: Answer = { selected_indices: [], confidence: "", clarification: "" };

function readDraft(key: string, questions: StudentQuestion[]): { answers: Record<string, Answer>; step: number } | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) || "null");
    if (!saved || typeof saved !== "object") return null;
    const answers: Record<string, Answer> = {};
    for (const question of questions) {
      const answer = saved.answers?.[question.id];
      if (!answer) continue;
      const selected = Array.isArray(answer.selected_indices)
        ? answer.selected_indices.filter((index: unknown) => typeof index === "number" && index >= 0 && index < question.options.length)
        : [];
      answers[question.id] = {
        selected_indices: question.type === "mcq" ? selected.slice(0, 1) : [...new Set<number>(selected)],
        confidence: CONFIDENCE.some((level) => level.value === answer.confidence) ? answer.confidence : "",
        clarification: typeof answer.clarification === "string" ? answer.clarification.slice(0, 2000) : "",
      };
    }
    const step = Number.isInteger(saved.step) ? Math.min(Math.max(saved.step, 0), questions.length) : 0;
    return { answers, step };
  } catch {
    return null;
  }
}

// Once a checkpoint can't be answered here any more (answered elsewhere, closed, or not this
// student's course), whatever this device kept for it is removed.
function useClearDraft(token: string) {
  const { data: student } = useSWR<Student>("/api/student/auth/me", api, { shouldRetryOnError: false, revalidateOnFocus: false });
  useEffect(() => {
    if (student) writeDraft(draftKey(student.student_id, token), null);
  }, [student, token]);
}

export function StudentCheckpoint({ token }: { token: string }) {
  const { data, error, mutate, isValidating } = useSWR<StudentQuestionSet>(`/api/student/question-sets/${token}`, api, {
    shouldRetryOnError: false,
    revalidateOnFocus: false,
  });
  const redirecting = useLoginRedirect(error, isValidating, `/student/checkpoints/${token}`);
  const [sentAt, setSentAt] = useState<string | null>(null);

  const title = data ? `${data.course_code} · Week ${data.week}` : "Checkpoint";
  const state = data?.state ?? (data?.already_submitted ? "already_submitted" : "open");

  let body: React.ReactNode;
  if (redirecting) body = null;
  else if (sentAt && data) body = <Submitted data={data} sentAt={sentAt} />;
  else if (error) {
    // The proxy answers "Not found." for a malformed link, the server "Checkpoint not found."
    body = ["Checkpoint not found.", "Not found."].includes(error.message)
      ? <NotFound />
      : <div className="stu-flow-content"><LoadFailed message={error.message} onRetry={() => void mutate()} /></div>;
  } else if (!data) body = <FlowSkeleton />;
  else if (state === "not_enrolled") body = <NotEnrolled data={data} token={token} />;
  else if (state === "closed" || state === "already_submitted") body = <AlreadyDone data={data} token={token} />;
  else body = <Flow data={data} token={token} onSent={setSentAt} />;

  return (
    <div className="stu-flow">
      <StudentHeader title={title} />
      {body}
    </div>
  );
}

function Flow({ data, token, onSent }: { data: StudentQuestionSet; token: string; onSent: (at: string) => void }) {
  const { data: student } = useSWR<Student>("/api/student/auth/me", api, { shouldRetryOnError: false, revalidateOnFocus: false });
  const questions = data.questions;
  const reviewStep = questions.length;
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedHere, setSavedHere] = useState(false);
  const [restored, setRestored] = useState(false);
  const submissionId = useRef("");
  const top = useRef<HTMLDivElement>(null);
  const key = student ? draftKey(student.student_id, token) : null;

  // Restore once the student is known, then save every change. Nothing is kept for a checkpoint
  // that was only opened.
  useEffect(() => {
    if (!key || restored) return;
    const draft = readDraft(key, questions);
    if (draft) {
      setAnswers(draft.answers);
      setStep(draft.step);
    }
    setRestored(true);
  }, [key, questions, restored]);
  useEffect(() => {
    if (!key || !restored) return;
    const entered = Object.keys(answers).length > 0 || step > 0;
    setSavedHere(writeDraft(key, entered ? { answers, step } : null));
  }, [answers, key, restored, step]);

  function go(next: number) {
    setStep(next);
    setError("");
    top.current?.scrollIntoView({ block: "start" });
  }

  function update(id: string, changes: Partial<Answer>) {
    setAnswers((current) => ({ ...current, [id]: { ...(current[id] || emptyAnswer), ...changes } }));
    setError("");
  }

  async function submit() {
    if (busy) return;
    if (questions.some((q) => !answers[q.id]?.selected_indices.length || !answers[q.id]?.confidence)) {
      setError("Choose an answer and confidence level for every question.");
      return;
    }
    setBusy(true);
    setError("");
    if (!submissionId.current) {
      submissionId.current = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    try {
      await api(`/api/student/question-sets/${token}/responses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: submissionId.current,
          answers: questions.map((q) => ({ question_id: q.id, ...answers[q.id] })),
        }),
      });
      if (key) writeDraft(key, null);
      onSent(new Date().toISOString());
      window.scrollTo({ top: 0 });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't send your answers. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const leaveHref = data.course_id ? `/student/courses/${data.course_id}` : "/student";
  const onReview = step === reviewStep;
  const progress = onReview ? 100 : Math.round(((step + 1) / (questions.length + 1)) * 100);

  return (
    <div className="stu-flow-body" ref={top}>
      <div className="stu-progress">
        <div className="stu-progress-row">
          <span className="stu-progress-label" aria-live="polite">{onReview ? "Review" : `Question ${step + 1} of ${questions.length}`}</span>
          <Link href={leaveHref} className="icon-button" aria-label="Leave for now. Your answers stay saved on this device." title="Leave for now">
            <X size={20} />
          </Link>
        </div>
        <div className="stu-progress-bar" aria-hidden><span style={{ width: `${progress}%` }} /></div>
      </div>

      <div className="stu-flow-content">
        {onReview ? (
          <ReviewStep questions={questions} answers={answers} savedHere={savedHere} error={error} busy={busy} onEdit={go} />
        ) : (
          <QuestionStep
            key={questions[step].id}
            question={questions[step]}
            answer={answers[questions[step].id] || emptyAnswer}
            onChange={(changes) => update(questions[step].id, changes)}
          />
        )}
      </div>

      <div className="stu-flow-bar">
        <div className="stu-flow-bar-inner">
          <button type="button" className="button secondary large" disabled={step === 0 || busy} onClick={() => go(step - 1)}>
            Back
          </button>
          {onReview ? (
            <button type="button" className="button primary large stu-flow-next" disabled={busy} onClick={() => void submit()}>
              {busy && <LoaderCircle size={17} className="animate-spin" aria-hidden />}
              {busy ? "Sending answers…" : "Submit answers"}
            </button>
          ) : (
            <button type="button" className="button primary large stu-flow-next" onClick={() => go(step + 1)}>
              {step === questions.length - 1 ? "Review answers" : "Next"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function QuestionStep({ question, answer, onChange }: {
  question: StudentQuestion;
  answer: Answer;
  onChange: (changes: Partial<Answer>) => void;
}) {
  const [noteOpen, setNoteOpen] = useState(Boolean(answer.clarification));
  // Saved answers can arrive after the first question has shown, so a restored note opens then.
  useEffect(() => {
    if (answer.clarification) setNoteOpen(true);
  }, [answer.clarification]);
  const choose = question.type === "mcq";

  function toggle(index: number, checked: boolean) {
    onChange({
      selected_indices: choose
        ? [index]
        : checked ? [...answer.selected_indices, index].sort((a, b) => a - b) : answer.selected_indices.filter((value) => value !== index),
    });
  }

  return (
    <>
      <fieldset className="stu-fieldset">
        <legend className="stu-question">
          <span className="stu-kicker">{question.concept}</span>
          <span className="stu-question-prompt"><RichText text={question.prompt} /></span>
          <span className={`stu-question-hint ${choose ? "" : "is-many"}`}>{choose ? "Choose one" : "Choose all that apply"}</span>
        </legend>
        <div className="stu-options">
          {question.options.map((option, index) => {
            const selected = answer.selected_indices.includes(index);
            return (
              <label key={index} className={`stu-option ${selected ? "is-selected" : ""} ${choose ? "" : "is-many"}`}>
                <input
                  type={choose ? "radio" : "checkbox"}
                  name={`answer-${question.id}`}
                  checked={selected}
                  onChange={(event) => toggle(index, event.target.checked)}
                />
                {!choose && <span className="stu-checkbox" aria-hidden>{selected && <Check size={14} strokeWidth={3} />}</span>}
                <span className="stu-letter" aria-hidden>{letter(index)}</span>
                <span className="stu-option-text"><RichText text={option} /></span>
              </label>
            );
          })}
        </div>
        {!choose && <p className="muted stu-small">{answer.selected_indices.length} chosen</p>}
      </fieldset>

      <fieldset className="stu-fieldset">
        <legend className="stu-label">How sure are you?</legend>
        <div className="stu-confidence">
          {CONFIDENCE.map((level) => (
            <label key={level.value} className={`stu-confidence-option ${answer.confidence === level.value ? "is-selected" : ""}`}>
              <input
                type="radio"
                name={`confidence-${question.id}`}
                value={level.value}
                checked={answer.confidence === level.value}
                onChange={() => onChange({ confidence: level.value })}
              />
              <strong>{level.label}</strong>
              <span>{level.meaning}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {noteOpen ? (
        <label className="field stu-note">
          <span>Note for your instructor <span className="optional">Optional</span></span>
          <textarea
            rows={3}
            maxLength={2000}
            value={answer.clarification}
            placeholder="Which part would you like clarified?"
            autoFocus={!answer.clarification}
            onChange={(event) => onChange({ clarification: event.target.value })}
          />
        </label>
      ) : (
        <button type="button" className="button ghost stu-note-toggle" onClick={() => setNoteOpen(true)}>
          <Plus size={16} aria-hidden />
          Add a note for your instructor
        </button>
      )}
    </>
  );
}

function ReviewStep({ questions, answers, savedHere, error, busy, onEdit }: {
  questions: StudentQuestion[];
  answers: Record<string, Answer>;
  savedHere: boolean;
  error: string;
  // While the answers are sending they can't be changed, so the screen keeps showing what was sent.
  busy: boolean;
  onEdit: (step: number) => void;
}) {
  const missing = questions.filter((q) => !answers[q.id]?.selected_indices.length || !answers[q.id]?.confidence).length;
  return (
    <>
      <h1 className="stu-flow-title">Check before you send</h1>
      <p className="muted">Tap a question to change it.</p>
      {missing > 0 && (
        <div className="banner banner-warning stu-gap" role={error ? "alert" : undefined}>
          <TriangleAlert size={17} aria-hidden />
          <span>{error || `${missing === 1 ? "1 question needs" : `${missing} questions need`} an answer and how sure you are before you can submit.`}</span>
        </div>
      )}
      {error && missing === 0 && (
        <div className="banner banner-danger stu-gap" role="alert">
          <TriangleAlert size={17} aria-hidden />
          <span>{error}</span>
        </div>
      )}
      <ol className="stu-review-list card">
        {questions.map((question, index) => {
          const answer = answers[question.id] || emptyAnswer;
          const problem = !answer.selected_indices.length ? "Choose an answer" : !answer.confidence ? "Pick how sure you are" : "";
          return (
            <li key={question.id}>
              <button type="button" className={`stu-review-item ${problem ? "is-missing" : ""}`} disabled={busy} onClick={() => onEdit(index)}>
                <span className="stu-review-number">Q{index + 1}</span>
                <span className="stu-review-letters" aria-label={answer.selected_indices.length ? `Answer ${answer.selected_indices.map(letter).join(", ")}` : undefined}>
                  {answer.selected_indices.map((selected) => <span className="stu-letter" key={selected} aria-hidden>{letter(selected)}</span>)}
                </span>
                <span className="stu-review-detail">
                  {problem ? (
                    <span className="stu-review-problem"><TriangleAlert size={15} aria-hidden />{problem}</span>
                  ) : (
                    <span>{confidenceLabel(answer.confidence)}</span>
                  )}
                  {answer.clarification.trim() && <span className="muted stu-small">Note added</span>}
                </span>
                <ChevronRight size={18} className="stu-chevron" aria-hidden />
              </button>
            </li>
          );
        })}
      </ol>
      <div className="stu-review-notes muted stu-small">
        {savedHere && <p><Check size={14} aria-hidden /> Saved on this device as you go</p>}
        <p>Classmates never see your answers. Your instructor sees class results without names.</p>
      </div>
    </>
  );
}

function Submitted({ data, sentAt }: { data: StudentQuestionSet; sentAt: string }) {
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(sentAt));
  return (
    <div className="stu-flow-content stu-done">
      <span className="stu-done-icon" aria-hidden><Check size={30} strokeWidth={2.5} /></span>
      <h1 className="stu-flow-title">Answers sent</h1>
      <p className="muted">
        {data.questions.length} {data.questions.length === 1 ? "answer" : "answers"} for {data.course_code} Week {data.week}, sent at {time}.
      </p>
      <p className="stu-ai-note">
        <AiDot />
        <span>Your personal review appears on your course page once your instructor creates it.</span>
      </p>
      <div className="stu-state-actions">
        {data.course_id && <Link href={`/student/courses/${data.course_id}`} className="button primary large block">Back to {data.course_code}</Link>}
        <Link href="/student" className={`button large block ${data.course_id ? "ghost" : "primary"}`}>Back to my courses</Link>
      </div>
    </div>
  );
}

// Answered while still open, or closed (answered or not).
function AlreadyDone({ data, token }: { data: StudentQuestionSet; token: string }) {
  useClearDraft(token);
  const closed = data.state === "closed";
  const answeredAt = data.submitted_at ?? null;
  const courseHref = data.course_id ? `/student/courses/${data.course_id}` : "/student";
  const yourAnswers = answeredAt && data.course_id && data.question_set_id
    ? `/student/courses/${data.course_id}/answered/${data.question_set_id}`
    : null;

  return (
    <div className="stu-flow-content">
      <div className="stu-state card">
        <span className={`stu-state-icon ${closed ? "is-neutral" : ""}`} aria-hidden>
          {closed ? <Lock size={22} /> : <CheckCircle2 size={24} />}
        </span>
        <h1 className="stu-state-title">
          {!closed ? "You've already answered this" : answeredAt ? "This checkpoint has closed" : "Closed before you answered"}
        </h1>
        <p className="muted">
          {!closed && answeredAt && <>Sent on {formatDateTime(answeredAt)}. You can answer each checkpoint once.</>}
          {!closed && !answeredAt && <>You can answer each checkpoint once.</>}
          {closed && answeredAt && <>You answered it on {shortDate(answeredAt)}. {data.has_review ? "Your personal review is ready." : "Your personal review appears on your course page once your instructor creates it."}</>}
          {closed && !answeredAt && <>This checkpoint closed{data.closed_at ? ` on ${shortDate(data.closed_at)}` : ""} before you answered it.</>}
        </p>
        <div className="stu-state-actions">
          {closed && data.has_review && data.course_id && (
            <Link className="button primary block" href={`/student/courses/${data.course_id}/insights/${data.week}`}>Read review</Link>
          )}
          {yourAnswers && <Link className={`button block ${closed && data.has_review ? "secondary" : "primary"}`} href={yourAnswers}>Your answers</Link>}
          <Link className={`button block ${yourAnswers || (closed && data.has_review) ? "ghost" : "primary"}`} href={courseHref}>
            {data.course_id ? `Back to ${data.course_code}` : "Back to my courses"}
          </Link>
        </div>
      </div>
    </div>
  );
}

function NotEnrolled({ data, token }: { data: StudentQuestionSet; token: string }) {
  useClearDraft(token);
  return (
    <div className="stu-flow-content">
      <div className="stu-state card">
        <span className="stu-state-icon is-warning" aria-hidden><UserRoundX size={22} /></span>
        <h1 className="stu-state-title">You&rsquo;re not in {data.course_code} yet</h1>
        <p className="muted">
          This checkpoint is for {data.course_code}{data.course_name ? ` ${data.course_name}` : ""}. Ask your instructor for the course QR or join link, join the course, then open this checkpoint again.
        </p>
        <div className="stu-state-actions">
          <Link className="button secondary block" href="/student">Back to my courses</Link>
        </div>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="stu-flow-content">
      <div className="stu-state card">
        <span className="stu-state-icon is-neutral" aria-hidden><Link2Off size={22} /></span>
        <h1 className="stu-state-title">This checkpoint link doesn&rsquo;t work</h1>
        <p className="muted">Check that the whole link was copied, or ask your instructor to share the checkpoint QR again.</p>
        <div className="stu-state-actions">
          <Link className="button secondary block" href="/student">Back to my courses</Link>
        </div>
      </div>
    </div>
  );
}

function FlowSkeleton() {
  return (
    <div className="stu-flow-content" role="status" aria-label="Loading checkpoint">
      <div className="stu-skeleton-head">
        <Skeleton width={110} height={12} />
        <Skeleton height={22} />
        <Skeleton width="70%" height={22} />
      </div>
      <div className="stu-options">
        {[0, 1, 2, 3].map((index) => <Skeleton key={index} height={56} radius={12} />)}
      </div>
      <Skeleton height={72} radius={12} />
    </div>
  );
}
