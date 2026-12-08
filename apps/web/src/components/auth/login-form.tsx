"use client";

import { Info, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { ErrorNotice } from "../ui";
import { AuthFrame, PasswordField, SessionCheck, useSession } from "./auth-frame";
import { authError, portals, returnNote, type PortalRole } from "./portals";

export function LoginForm({ role = "student" }: { role?: PortalRole }) {
  const portal = portals[role];
  const params = useSearchParams();
  const next = portal.returnPath(params.get("next"));
  const note = returnNote(next);
  const { session, logOut } = useSession(portal.authApi, next, params.has("next"));
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`${portal.authApi}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(role === "student" ? { identifier, password } : { email: identifier, password }),
      });
      window.location.replace(next);
    } catch (cause) {
      setError(authError(cause, "Couldn't sign you in. Try again."));
      setBusy(false);
    }
  }

  return (
    <AuthFrame portal={portal}>
      {session.state !== "signed-out" ? <SessionCheck session={session} next={next} onLogOut={logOut} /> : (
        <>
          {note && <div className="banner banner-info auth-note"><Info size={18} aria-hidden /><span>{note}</span></div>}
          <h1>{portal.loginTitle}</h1>
          <p className="auth-help">{portal.loginHelp}</p>
          <form className="auth-form" onSubmit={submit}>
            <label className="field">
              {portal.identifierLabel}
              <input
                required
                type={role === "student" ? "text" : "email"}
                value={identifier}
                maxLength={320}
                autoComplete={role === "student" ? "username" : "email"}
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={Boolean(error) || undefined}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </label>
            <PasswordField
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              visible={showPassword}
              onToggle={() => setShowPassword((shown) => !shown)}
              invalid={Boolean(error)}
            />
            {error && <ErrorNotice message={error} />}
            <button className="button primary large block" disabled={busy}>
              {busy && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <p className="auth-link">
            {portal.registerPrompt} <Link className="text-link" href={`${portal.registerPage}?next=${encodeURIComponent(next)}`}>Create an account</Link>
          </p>
          <p className="auth-link auth-other">
            {portal.otherPortal.prompt} <Link className="text-link" href={portal.otherPortal.href}>{portal.otherPortal.label}</Link>
          </p>
        </>
      )}
    </AuthFrame>
  );
}
