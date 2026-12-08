import Link from "next/link";
import { ArrowRight, Lightbulb } from "lucide-react";
import type { InstructorInsightStatus } from "@/lib/types";
import { insightsHref } from "./shared";

// The step after results: close the week and create insights, or read the ones already made.
export function WrapUpPanel({ courseId, week, anyLive, insight }: {
  courseId: string;
  week: number;
  anyLive: boolean;
  insight: InstructorInsightStatus | undefined;
}) {
  const hasReport = !!insight?.class_status;
  if (anyLive || !hasReport) {
    return (
      <section className="rs-wrap-up" aria-labelledby="wrap-up-title">
        <div>
          <h2 id="wrap-up-title">{anyLive ? "Ready to wrap up?" : `Create insights for Week ${week}`}</h2>
          <p>
            {anyLive
              ? "Closes the week's open checkpoints and writes the class report. You choose whether students get personal reviews."
              : "Writes the class report from every checkpoint this week. You choose whether students get personal reviews."}
          </p>
        </div>
        <Link className="button primary" href={insightsHref(courseId, week, true)}>
          <span className="ai-dot" aria-hidden />
          {anyLive ? "Close week and create insights" : "Create insights"}
        </Link>
      </section>
    );
  }
  return (
    <section className="rs-wrap-up is-quiet" aria-labelledby="wrap-up-title">
      <div>
        <h2 id="wrap-up-title">Week {week} insights</h2>
        <p>The class report covers every checkpoint this week.</p>
      </div>
      <Link className="button secondary" href={insightsHref(courseId, week)}>
        <Lightbulb size={16} aria-hidden /> Read insights <ArrowRight size={15} aria-hidden />
      </Link>
    </section>
  );
}
