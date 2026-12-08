import { Check, X } from "lucide-react";
import type { ConfidenceByOutcome } from "@/lib/types";
import { confidenceLabel, levels, outcomes } from "./shared";

// The class's totals, and the one key for the option bars' colours.
export function ConfidenceTable({ confidence }: { confidence: ConfidenceByOutcome }) {
  return (
    <div className="rs-confidence">
      <table>
        <colgroup>
          <col className="rs-confidence-label" />
          <col />
          <col />
          <col />
        </colgroup>
        <thead>
          <tr>
            <td />
            <th scope="colgroup" colSpan={3} className="rs-confidence-group">Student confidence</th>
          </tr>
          <tr>
            <th><span className="sr-only">Answer</span></th>
            {levels.map((level) => <th scope="col" key={level}>{confidenceLabel[level]}</th>)}
          </tr>
        </thead>
        <tbody>
          {outcomes.map((outcome) => (
            <tr key={outcome}>
              <th scope="row">
                {outcome === "right"
                  ? <span className="rs-outcome"><Check size={14} className="rs-icon-right" aria-hidden /> Correct</span>
                  : <span className="rs-outcome"><X size={14} className="rs-icon-wrong" aria-hidden /> Wrong</span>}
              </th>
              {levels.map((level) => (
                <td key={level} className={`rs-fill is-${outcome} is-${level}`}>
                  {confidence[outcome][level]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="rs-help">All answers this checkpoint. The bars below use the same colours.</p>
    </div>
  );
}
