"use client";

import { useRef } from "react";

export type SegmentOption<T extends string> = { value: T; label: React.ReactNode; icon?: React.ReactNode; ariaLabel?: string };

// A segmented control for choosing one of a few options, such as All / Open / Answered.
// It is a radio group, so arrow keys move between options.
export function Segmented<T extends string>({ options, value, onChange, label, block = false, className = "" }: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  // Accessible name of the group.
  label: string;
  // Stretch to the full width with equal segments (useful on phones).
  block?: boolean;
  className?: string;
}) {
  const group = useRef<HTMLDivElement>(null);

  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    group.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  }

  return (
    <div ref={group} className={`segmented-control ${block ? "is-block" : ""} ${className}`} role="radiogroup" aria-label={label}>
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={option.ariaLabel}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
