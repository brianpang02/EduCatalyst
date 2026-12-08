"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { ClassInsightNumbers, ClassInsightQuestion, ClassInsightWeek, ClassReinforcementPerformance } from "@/lib/types";
import { plural, resultsHref } from "../results/shared";
import { difficultyMix, mainMistake } from "./helpers";
import { RichText } from "@/components/ui/rich-text";

const TOP_QUESTIONS = 5;

export function QuestionsTable({ courseId, questions }: { courseId: string; questions: ClassInsightQuestion[] }) {
  const [showAll, setShowAll] = useState(false);
  const hardest = [...questions].sort(
    (a, b) => (a.percent_correct ?? 101) - (b.percent_correct ?? 101) || a.number - b.number,
  );
  const visible = showAll ? hardest : hardest.slice(0, TOP_QUESTIONS);
  return (
    <section className="card ci-panel" aria-labelledby="ci-questions-title">
      <h2 id="ci-questions-title" className="ci-panel-title">All questions, hardest first</h2>
      <p className="rs-help">Across every checkpoint this week. Each question links to its results.</p>
      <div className="ci-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Question</th>
              <th scope="col">Concept</th>
              <th scope="col">Correct</th>
              <th scope="col">Not too sure</th>
              <th scope="col">Main mistake</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((question) => (
              <tr key={question.id}>
                <td><Link href={resultsHref(courseId, question.set_id, question.set_position)} className="ci-link">Q{question.number}</Link></td>
                <td>{question.concept}</td>
                <td className="ci-num">{question.answered ? `${question.right_count} of ${question.answered}` : "No answers"}</td>
                <td className="ci-num">{question.answered ? question.confidence.right.low + question.confidence.wrong.low : "–"}</td>
                <td>{mainMistake(question)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hardest.length > TOP_QUESTIONS && (
        <button type="button" className="button ghost small ci-more-button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          <ChevronDown size={15} className={showAll ? "rotate-180" : ""} aria-hidden />
          {showAll ? "Show fewer" : `Show the other ${plural(hardest.length - TOP_QUESTIONS, "question")}`}
        </button>
      )}
    </section>
  );
}

export function WeekComparison({ history, current }: { history: ClassInsightWeek[]; current: number }) {
  return (
    <section className="card ci-panel" aria-labelledby="ci-compare-title">
      <h2 id="ci-compare-title" className="ci-panel-title">Compared with other weeks</h2>
      <ul className="ci-rows">
        {history.map((week) => (
          <li key={week.week} className={week.week === current ? "is-current" : ""}>
            <div className="ci-row-top">
              <b>Week {week.week}</b>
              <span className="ci-track" aria-hidden><span style={{ width: `${week.percent_correct ?? 0}%` }} /></span>
              <b className="ci-num">{week.percent_correct === null ? "–" : `${week.percent_correct}%`}</b>
            </div>
            <span className="rs-help">
              {difficultyMix(week)} · {week.responded_count} of {week.enrolled_count} responded{week.open ? " · still open" : ""}
            </span>
          </li>
        ))}
      </ul>
      <p className="rs-help ci-foot">Each week has different questions, so treat this as a rough guide.</p>
    </section>
  );
}

export function StudentSpread({ numbers }: { numbers: ClassInsightNumbers }) {
  const missing = numbers.enrolled_count - numbers.responded_count;
  return (
    <section className="card ci-panel" aria-labelledby="ci-spread-title">
      <h2 id="ci-spread-title" className="ci-panel-title">How students spread this week</h2>
      <ul className="ci-rows">
        {numbers.student_spread.map((group) => (
          <li key={group.label}>
            <div className="ci-row-top ci-spread-row">
              <b>{group.label}</b>
              <span className="ci-track" aria-hidden>
                <span style={{ width: `${numbers.responded_count ? (group.count * 100) / numbers.responded_count : 0}%` }} />
              </span>
              <span className="ci-num">{plural(group.count, "student")}</span>
            </div>
          </li>
        ))}
      </ul>
      <p className="rs-help ci-foot">
        Share of each student’s answers correct, with no names.{missing > 0 ? ` ${missing} didn't respond.` : ""}
      </p>
    </section>
  );
}

export function ReinforcementPerformance({ courseId, performance, questions, summary }: {
  courseId: string;
  performance: ClassReinforcementPerformance[];
  questions: Map<string, ClassInsightQuestion>;
  summary?: string | null;
}) {
  return (
    <section className="ci-section" aria-labelledby="ci-reinforcement-title">
      <h2 id="ci-reinforcement-title" className="ci-heading">How the class did on reinforcement questions</h2>
      {summary && <p className="ci-section-lead"><RichText text={summary} /></p>}
      <div className="ci-reinforcement">
        {performance.map((group) => (
          <article key={group.insight_week} className="card ci-reinforcement-card">
            <div className="ci-reinforcement-top">
              <h3>From Week {group.insight_week} insights</h3>
              <strong className="ci-num">{group.percent_correct === null ? "–" : `${group.percent_correct}% correct`}</strong>
            </div>
            <p className="rs-help">
              {plural(group.question_count, "question")} · {group.responded_count} students responded · {group.answer_count} answers
            </p>
            <div className="ci-reinforcement-flags">
              <span>{group.high_confidence_wrong} wrong and certain</span>
              <span>{group.low_confidence_correct} correct but not too sure</span>
            </div>
            <ul>
              {group.questions.map((question) => {
                const full = questions.get(question.question_id);
                return (
                  <li key={question.question_id}>
                    {full
                      ? <Link href={resultsHref(courseId, full.set_id, full.set_position)} className="ci-link">Q{full.number} · {question.concept}</Link>
                      : question.concept}
                    <span className="ci-num">
                      {question.percent_correct === null ? "–" : `${question.percent_correct}% correct`}
                      {question.high_confidence_wrong > 0 && ` · ${question.high_confidence_wrong} wrong and certain`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
