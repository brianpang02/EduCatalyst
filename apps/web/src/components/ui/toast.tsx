"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "success" | "info" | "danger";
type Toast = { id: number; message: string; tone: ToastTone };
type ShowToast = (message: string, tone?: ToastTone) => void;

const ToastContext = createContext<ShowToast | null>(null);
// Errors stay a little longer, since they usually need reading.
const DURATION: Record<ToastTone, number> = { success: 3500, info: 4500, danger: 7000 };
const icons = { success: CheckCircle2, info: Info, danger: AlertCircle };

// Brief confirmations after an action ("Published", "Link copied") and matching friendly
// errors. Mounted once in the root layout. Bottom right on wide screens, bottom centre on phones.
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  const show = useCallback<ShowToast>((message, tone = "success") => {
    const id = nextId.current++;
    // The same message twice in a row replaces the first instead of stacking.
    setToasts((current) => [...current.filter((toast) => toast.message !== message), { id, message, tone }].slice(-3));
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* The live regions stay mounted so screen readers announce each new toast. */}
      <div className="toast-region">
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.filter((toast) => toast.tone !== "danger").map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />)}
        </div>
        <div className="toast-stack" role="alert" aria-live="assertive">
          {toasts.filter((toast) => toast.tone === "danger").map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />)}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const Icon = icons[toast.tone];
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), DURATION[toast.tone]);
    return () => window.clearTimeout(timer);
  }, [paused, toast, onDismiss]);
  return (
    <div className={`toast toast-${toast.tone}`} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <Icon size={18} aria-hidden />
      <span>{toast.message}</span>
      <button type="button" className="icon-button small" aria-label="Dismiss" onClick={() => onDismiss(toast.id)}>
        <X size={15} />
      </button>
    </div>
  );
}

// const toast = useToast(); toast("Published"); toast("Couldn't publish. Try again.", "danger");
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast must be used inside ToastProvider.");
  return show;
}
