"use client";

import { useEffect, useId, useRef } from "react";
import { AlertCircle, LoaderCircle, RefreshCw, X } from "lucide-react";

// The shared kit. Import from here or straight from "@/components/ui/<name>".
export { Logo, LogoMark } from "./ui/logo";
export { StatusChip, AiDot, type ChipTone } from "./ui/status-chip";
export { Skeleton, SkeletonText, SkeletonHeader, SkeletonCards, SkeletonRows, SkeletonBlock } from "./ui/skeleton";
export { EmptyState } from "./ui/empty-state";
export { PageHeader } from "./ui/page-header";
export { ToastProvider, useToast, type ToastTone } from "./ui/toast";
export { Menu, type MenuItem } from "./ui/menu";
export { CopyField } from "./ui/copy-field";
export { QrPanel } from "./ui/qr-panel";
export { Segmented, type SegmentOption } from "./ui/segmented";
export { WeekStatusPhrase } from "./ui/week-status";
export { StudentHeader } from "./ui/student-header";

export function Dialog({ title, eyebrow, children, onClose, busy = false, wide = false }: {
  title: string;
  eyebrow?: string;
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = ref.current;
    element?.showModal();
    // showModal() moves focus to the first control (the close button), after React has applied
    // autoFocus. Fields and buttons marked data-autofocus get it back.
    element?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      element?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? "dialog-wide" : ""}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="dialog-surface">
        <div className="dialog-header">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h2 id={id}>{title}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close dialog" title="Close" disabled={busy} onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function ErrorNotice({ message, onRetry }: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="error-notice" role="alert">
      <AlertCircle size={18} className="shrink-0" />
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="icon-button" title="Try again" aria-label="Try again" onClick={onRetry}>
          <RefreshCw size={17} />
        </button>
      )}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <LoaderCircle size={22} className="animate-spin" />
      <span>{label}</span>
    </div>
  );
}

// A page with no navigation, optionally under a header (the student portal passes its own).
export function PlainShell({ children, header }: { children: React.ReactNode; header?: React.ReactNode }) {
  return (
    <div className="app-shell student-app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {header}
      <main id="main" className="student-shell">{children}</main>
      <footer className="app-footer">
        <span>EduCatalyst &copy; 2026</span>
      </footer>
    </div>
  );
}
