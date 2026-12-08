import { AlertTriangle, Check, FileText, Lock, Pencil, RefreshCw } from "lucide-react";
import type { WeekIcon, WeekStatus } from "@/lib/week-status";

function Icon({ icon }: { icon: WeekIcon }) {
  switch (icon) {
    case "live":
      return <span className="week-phrase-live" />;
    case "circle":
      return <span className="week-phrase-hollow" />;
    case "spinner":
      return <span className="chip-spinner" />;
    case "file":
      return <FileText size={13} strokeWidth={2.6} />;
    case "pencil":
      return <Pencil size={13} strokeWidth={2.6} />;
    case "lock":
      return <Lock size={13} strokeWidth={2.6} />;
    case "check":
      return <Check size={13} strokeWidth={2.6} />;
    case "refresh":
      return <RefreshCw size={13} strokeWidth={2.6} />;
    case "alert":
      return <AlertTriangle size={13} strokeWidth={2.6} />;
  }
}

// The week's one status phrase with its matching icon, from weekStatus(). The action button is
// left to the page, since where it goes depends on the screen.
export function WeekStatusPhrase({ status }: { status: Pick<WeekStatus, "tone" | "icon" | "phrase"> }) {
  return (
    <span className={`week-phrase tone-${status.tone}`}>
      <span className="week-phrase-icon" aria-hidden>
        <Icon icon={status.icon} />
      </span>
      <span>{status.phrase}</span>
    </span>
  );
}
