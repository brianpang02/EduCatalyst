"use client";

import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { api } from "@/lib/api";
import { clearSavedCheckpoints } from "../student/saved-answers";
import { Logo } from "../ui/logo";
import type { Portal } from "./portals";

// Split screen on desktop: a green panel with the logo, the headline and one line on the left,
// the form on the right. On phones the panel becomes a slim green bar with the logo.
export function AuthFrame({ portal, children }: { portal: Portal; children: React.ReactNode }) {
  return (
    <div className="public-screen auth-screen">
      <aside className="auth-panel">
        <Logo size={36} href="/" />
        <div className="auth-panel-text">
          <h2>Close the gap after every lecture.</h2>
          <p>{portal.panelText}</p>
        </div>
        <p className="auth-panel-footer">EduCatalyst © 2026</p>
      </aside>
      <section className="auth-main">
        <div className="auth-form-wrap">{children}</div>
      </section>
    </div>
  );
}

type Me = { name?: string; email?: string; student_id?: string };
export type Session = { state: "checking" } | { state: "signed-out" } | { state: "signed-in"; me: Me };

// F-1: a visitor already signed in to this portal is never signed out by opening this page.
// Sent here by a link that names where to go (`?next=`), they continue there straight away.
// Opening the page on its own (from the landing page, say) shows who is signed in, with
// Continue and a way to switch account, which matters on shared lab computers.
export function useSession(authApi: string, next: string, goStraightOn: boolean) {
  const [session, setSession] = useState<Session>({ state: "checking" });
  useEffect(() => {
    let active = true;
    // A slow or stuck check never holds back the form: after a few seconds it shows anyway.
    const giveUp = window.setTimeout(() => {
      if (active) setSession((current) => (current.state === "checking" ? { state: "signed-out" } : current));
    }, 4000);
    api<Me>(`${authApi}/me`)
      .then((me) => {
        if (!active) return;
        if (goStraightOn) window.location.replace(next);
        else setSession({ state: "signed-in", me });
      })
      .catch(() => {
        if (active) setSession({ state: "signed-out" });
      });
    return () => {
      active = false;
      window.clearTimeout(giveUp);
    };
  }, [authApi, next, goStraightOn]);

  async function logOut() {
    await api(`${authApi}/logout`, { method: "POST" }).catch(() => undefined);
    // Answers kept on this device go with the student, as with the header's Log out.
    if (authApi === "/api/student/auth") clearSavedCheckpoints();
    setSession({ state: "signed-out" });
  }
  return { session, logOut };
}

export function SessionCheck({ session, next, onLogOut }: { session: Session; next: string; onLogOut: () => void }) {
  if (session.state === "signed-in") {
    const { name, student_id, email } = session.me;
    return (
      <div className="auth-signed-in">
        <h1>You&apos;re signed in</h1>
        <p className="auth-help">
          As <strong>{name || email}</strong>{student_id ? ` (${student_id})` : email && name ? ` (${email})` : ""}.
        </p>
        <a className="button primary large block" href={next}>Continue</a>
        <p className="auth-link">Not you? <button type="button" className="text-link" onClick={onLogOut}>Log out</button></p>
      </div>
    );
  }
  return (
    <div className="auth-session" role="status">
      <LoaderCircle size={22} className="animate-spin" aria-hidden />
      <p className="muted">Checking your session…</p>
    </div>
  );
}

export function PasswordField({ label, value, onChange, autoComplete, visible, onToggle, minLength, invalid, describedBy }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  visible: boolean;
  onToggle?: () => void;
  minLength?: number;
  invalid?: boolean;
  describedBy?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="password-input">
        <input
          id={id}
          required
          type={visible ? "text" : "password"}
          value={value}
          minLength={minLength}
          maxLength={128}
          autoComplete={autoComplete}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        />
        {onToggle && (
          <button type="button" className="password-toggle" aria-pressed={visible} onClick={onToggle}>
            {visible ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
            {visible ? "Hide" : "Show"}
            <span className="sr-only"> password</span>
          </button>
        )}
      </span>
    </div>
  );
}
