"use client";

import Link from "next/link";
import { useEffect } from "react";
import { LogoMark } from "../ui/logo";

// A centred card with the logo mark, used by the error and not-found pages.
export function StatusScreen({ title, body, children, alert = false }: {
  title: string;
  body: string;
  children: React.ReactNode;
  alert?: boolean;
}) {
  return (
    <section className="status-screen">
      <div className="status-card" role={alert ? "alert" : undefined}>
        <LogoMark size={48} />
        <h1>{title}</h1>
        <p>{body}</p>
        <div className="status-actions">{children}</div>
      </div>
    </section>
  );
}

// The body of every error.tsx: a retry and a way back to the portal's home page.
export function ErrorScreen({ error, retry, home, homeLabel }: {
  error: Error & { digest?: string };
  retry: () => void;
  home: string;
  homeLabel: string;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusScreen
      alert
      title="We couldn't load this page"
      body="Check your connection and try again. If it keeps happening, reload the page."
    >
      <button type="button" className="button primary large" onClick={() => retry()}>Try again</button>
      <Link className="button secondary large" href={home}>{homeLabel}</Link>
      {error.digest && <p className="status-reference">Reference {error.digest}</p>}
    </StatusScreen>
  );
}
