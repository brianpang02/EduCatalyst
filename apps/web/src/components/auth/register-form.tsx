"use client";

import { Check, Info, LoaderCircle, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { ErrorNotice } from "../ui";
import { AuthFrame, PasswordField, SessionCheck, useSession } from "./auth-frame";
import { authError, portals, returnNote, type PortalRole } from "./portals";

export function RegisterForm({ role = "student" }: { role?: PortalRole }) {
  const portal = portals[role];
  const params = useSearchParams();
  const next = portal.returnPath(params.get("next"));
  const note = returnNote(next);
  const { session, logOut } = useSession(portal.authApi, next, params.has("next"));
  const [form, setForm] = useState({ student_id: "", name: "", email: "", password: "", confirm: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const longEnough = form.password.length >= 8;
  const matches = form.confirm !== "" && form.confirm === form.password;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (form.password !== form.confirm) { setError("Passwords do not match."); return; }
    setBusy(true); setError("");
    const account = { name: form.name, email: form.email, password: form.password };
    try {
      await api(`${portal.authApi}/register`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(role === "student" ? { student_id: form.student_id, ...account } : account),
      });
      window.location.replace(next);
    } catch (cause) {
      setError(authError(cause, "Couldn’t create your account. Try again."));
      setBusy(false);
    }
  }

  return (
    <AuthFrame portal={portal}>
      {session.state !== "signed-out" ? <SessionCheck session={session} next={next} onLogOut={logOut} /> : (
        <>
          {note && <div className="banner banner-info auth-note"><Info size={18} aria-hidden /><span>{note}</span></div>}
          <h1>{portal.registerTitle}</h1>
          <p className="auth-help">{portal.registerHelp}</p>
          <form className="auth-form" onSubmit={submit}>
            <label className="field">Full name<input required maxLength={160} autoComplete="name" value={form.name} onChange={(e) => update("name", e.target.value)} /></label>
            {role === "student" && (
              <label className="field">Student ID
                <input required maxLength={40} autoComplete="username" autoCapitalize="characters" spellCheck={false} value={form.student_id} onChange={(e) => update("student_id", e.target.value)} />
              </label>
            )}
            <label className="field">Email
              <input required type="email" maxLength={320} autoComplete={role === "student" ? "email" : "username"} autoCapitalize="none" spellCheck={false} value={form.email} onChange={(e) => update("email", e.target.value)} />
            </label>
            <div>
              <PasswordField
                label="Password" value={form.password} onChange={(value) => update("password", value)}
                autoComplete="new-password" minLength={8} describedBy="password-length"
                visible={showPassword} onToggle={() => setShowPassword((shown) => !shown)}
              />
              <Hint id="password-length" state={form.password === "" ? "neutral" : longEnough ? "ok" : "bad"}>At least 8 characters</Hint>
            </div>
            <div>
              <PasswordField
                label="Confirm password" value={form.confirm} onChange={(value) => update("confirm", value)}
                autoComplete="new-password" minLength={8} describedBy={form.confirm ? "password-match" : undefined}
                visible={showPassword} invalid={form.confirm !== "" && !matches}
              />
              {form.confirm !== "" && (
                <Hint id="password-match" state={matches ? "ok" : "bad"}>{matches ? "Passwords match" : "Passwords don't match"}</Hint>
              )}
            </div>
            {error && <ErrorNotice message={error} />}
            <button className="button primary large block" disabled={busy}>
              {busy && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
              {busy ? "Creating account…" : "Create account"}
            </button>
          </form>
          <p className="auth-link">Already registered? <Link className="text-link" href={`${portal.loginPage}?next=${encodeURIComponent(next)}`}>Sign in</Link></p>
        </>
      )}
    </AuthFrame>
  );
}

// A live check under a password field, with an icon so it never relies on colour alone.
function Hint({ id, state, children }: { id: string; state: "neutral" | "ok" | "bad"; children: React.ReactNode }) {
  return (
    <p id={id} className={`auth-hint ${state}`}>
      {state === "ok" && <Check size={14} aria-hidden />}
      {state === "bad" && <X size={14} aria-hidden />}
      {children}
    </p>
  );
}
