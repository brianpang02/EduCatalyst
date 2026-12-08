import Link from "next/link";
import { ChevronLeft } from "lucide-react";

// The top of every page: an optional back link, eyebrow, title, a meta line and actions.
// Actions sit on the right on wide screens and wrap below the title on phones.
export function PageHeader({ eyebrow, title, meta, actions, back, className = "" }: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  className?: string;
}) {
  return (
    <header className={`page-header ${className}`}>
      <div className="page-header-text">
        {back && (
          <Link href={back.href} className="back">
            <ChevronLeft size={16} aria-hidden />
            {back.label}
          </Link>
        )}
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {meta && <div className="page-header-meta">{meta}</div>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}
