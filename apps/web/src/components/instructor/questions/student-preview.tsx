"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Question } from "@/lib/types";
import { Dialog } from "../../ui";
import { questionKind } from "../option-analysis";
import { letter } from "./shared";
import { RichText } from "@/components/ui/rich-text";

const confidence = [
  { value: "low", label: "Not too sure", meaning: "I’m unsure or guessing" },
  { value: "medium", label: "Fairly sure", meaning: "I think so, but not fully" },
  { value: "high", label: "Certain", meaning: "I could explain why" },
];

// What a student's phone shows for the included questions. Nothing here is saved.
export function StudentPreview({ questions, onClose }: { questions: Question[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Record<string, number[]>>({});
  const [sure, setSure] = useState<Record<string, string>>({});
  const question = questions[Math.min(index, questions.length - 1)];
  if (!question) return null;
  const chosen = picked[question.id] ?? [];

  function choose(option: number) {
    setPicked((current) => {
      const now = current[question.id] ?? [];
      const next = question.type === "mcq" ? [option] : now.includes(option) ? now.filter((item) => item !== option) : [...now, option];
      return { ...current, [question.id]: next };
    });
  }

  return (
    <Dialog title="Preview as student" onClose={onClose}>
      <div className="sp">
        <p className="field-hint">What students see on their phones. Only included questions are shown, and nothing is saved.</p>
        <div className="sp-phone">
          <div className="sp-progress">
            <span>{index + 1} of {questions.length}</span>
            <span className="sp-tag">Preview</span>
          </div>
          <div className="sp-track" aria-hidden><span style={{ width: `${((index + 1) / questions.length) * 100}%` }} /></div>
          <h3><RichText text={question.prompt} /></h3>
          <p className="muted sp-kind">{questionKind(question.type)}</p>
          <div className="sp-options" role={question.type === "mcq" ? "radiogroup" : "group"} aria-label="Options">
            {question.options.map((option, i) => (
              <button
                key={i}
                type="button"
                role={question.type === "mcq" ? "radio" : "checkbox"}
                aria-checked={chosen.includes(i)}
                className={`sp-option ${chosen.includes(i) ? "is-picked" : ""}`}
                onClick={() => choose(i)}
              >
                <span className="qc-letter">{letter(i)}</span>
                <span><RichText text={option} /></span>
              </button>
            ))}
          </div>
          <p className="sp-sure-label">How sure are you?</p>
          <div className="sp-sure" role="radiogroup" aria-label="How sure are you?">
            {confidence.map((level) => (
              <button
                key={level.value}
                type="button"
                role="radio"
                aria-checked={sure[question.id] === level.value}
                className={sure[question.id] === level.value ? "is-picked" : ""}
                onClick={() => setSure((current) => ({ ...current, [question.id]: level.value }))}
              >
                <strong>{level.label}</strong>
                <span>{level.meaning}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="sp-nav">
          <button type="button" className="button secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            <ChevronLeft size={16} aria-hidden /> Previous
          </button>
          <button type="button" className="button secondary" disabled={index >= questions.length - 1} onClick={() => setIndex(index + 1)}>
            Next <ChevronRight size={16} aria-hidden />
          </button>
        </div>
      </div>
    </Dialog>
  );
}
