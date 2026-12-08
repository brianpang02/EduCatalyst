import { Check, Circle, RefreshCw, X } from "lucide-react";
import { formatDate } from "@/lib/api";
import type { InstructorInsightStatus } from "@/lib/types";
import { StatusChip } from "../../ui";
import { isGenerating } from "./helpers";

type Status = InstructorInsightStatus["class_status"];

function Chip({ status }: { status: Status }) {
  if (!status) return <StatusChip tone="neutral" icon={<Circle size={10} />}>Not created</StatusChip>;
  if (isGenerating(status)) return <StatusChip tone="ai" icon="spinner">Writing</StatusChip>;
  if (status === "stale") return <StatusChip tone="warning" icon={<RefreshCw size={12} />}>Out of date</StatusChip>;
  if (status === "failed") return <StatusChip tone="danger" icon={<X size={12} />}>Failed</StatusChip>;
  return <StatusChip tone="success" icon={<Check size={12} />}>Ready</StatusChip>;
}

// The class report and the students' personal reviews are made separately, so each has its own status.
export function ReportStatuses({ insight }: { insight: InstructorInsightStatus | undefined }) {
  const classStatus = insight?.class_status ?? null;
  const studentsRunning = isGenerating(insight?.status);
  // Without saved reviews, the last run's own status still says whether it failed.
  const studentStatus: Status = studentsRunning ? "running" : insight?.insight_status ?? insight?.status ?? null;
  const reviews = insight?.student_reviews;
  const counts = reviews && (reviews.completed || reviews.failed || reviews.stale)
    ? [
      `${reviews.completed} ready`,
      reviews.failed ? `${reviews.failed} failed` : "",
      // While a run is going, stale reviews are the ones still to be rewritten.
      reviews.stale ? `${reviews.stale} ${studentsRunning ? "to go" : "out of date"}` : "",
    ].filter(Boolean).join(" · ")
    : "";
  return (
    <div className="ci-statuses">
      <div className="ci-status">
        <span className="ci-status-name">Class report</span>
        <Chip status={classStatus} />
        {classStatus && !isGenerating(classStatus) && insight?.class_completed_at && (
          <span className="ci-status-meta">{formatDate(insight.class_completed_at)}</span>
        )}
      </div>
      <div className="ci-status">
        <span className="ci-status-name">Student reviews</span>
        <Chip status={studentStatus} />
        {studentStatus === "completed" && insight?.generated_at && (
          <span className="ci-status-meta">{formatDate(insight.generated_at)}</span>
        )}
        {counts && <span className="ci-status-meta">{counts}</span>}
      </div>
    </div>
  );
}
