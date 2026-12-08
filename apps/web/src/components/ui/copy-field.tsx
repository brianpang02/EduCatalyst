"use client";

import { useId, useRef } from "react";
import { Copy } from "lucide-react";
import { useToast } from "./toast";

// A read-only link with a Copy button. The clipboard API only works on secure pages, and the
// demo opens the app on the computer's network address over plain http, so copying falls back
// to selecting the text and the browser's copy command.
export function CopyField({ value, label, toastMessage = "Link copied", buttonLabel = "Copy" }: {
  value: string;
  label?: string;
  toastMessage?: string;
  buttonLabel?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const id = useId();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast(toastMessage);
      return;
    } catch {}
    input.current?.focus();
    input.current?.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {}
    toast(copied ? toastMessage : "Link selected. Copy it with your keyboard.", copied ? "success" : "info");
  }

  return (
    <div className="copy-field-wrap">
      {label && <label className="copy-field-label" htmlFor={id}>{label}</label>}
      <div className="copy-field">
        <input id={id} ref={input} readOnly value={value} aria-label={label ? undefined : "Link"} onFocus={(event) => event.target.select()} />
        <button type="button" className="button secondary" onClick={() => void copy()}>
          <Copy size={16} aria-hidden />
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}
