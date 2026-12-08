export type ChipTone = "neutral" | "draft" | "live" | "closed" | "success" | "warning" | "danger" | "ai" | "primary";

// One chip vocabulary for checkpoints, materials, reports and schedules.
// Every chip pairs an icon with its colour, so it never relies on colour alone.
// `icon` takes any element, or the shorthands "dot" (live gets a pulse), "spinner" and "ai"
// (the amber AI dot). Live and AI chips default to their dot when no icon is given.
export function StatusChip({ tone = "neutral", icon, children, className = "", title }: {
  tone?: ChipTone;
  icon?: React.ReactNode | "dot" | "spinner" | "ai";
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  const shown = icon ?? (tone === "live" ? "dot" : tone === "ai" ? "ai" : null);
  return (
    <span className={`chip chip-${tone} ${className}`} title={title}>
      {shown === "dot" ? <span className="chip-dot" aria-hidden /> :
        shown === "spinner" ? <span className="chip-spinner" aria-hidden /> :
        shown === "ai" ? <span className="ai-dot" aria-hidden /> :
        shown}
      {children}
    </span>
  );
}

// The amber dot that marks AI-made content, for use outside chips.
export function AiDot({ label }: { label?: string }) {
  return <span className="ai-dot" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
