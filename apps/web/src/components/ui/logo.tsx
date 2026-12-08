import Link from "next/link";

// The Checkpoint Path mark: two answered nodes, a tick, and the amber signal dot.
// The same amber dot marks AI-made content elsewhere in the app.
export function LogoMark({ size = 32, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect width="64" height="64" rx="15" fill="#28745E" />
      <path d="M17 33l10 10 20-22" fill="none" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="17" cy="33" r="5" fill="#FFFFFF" />
      <circle cx="27" cy="43" r="5" fill="#FFFFFF" />
      <circle cx="47" cy="21" r="6.5" fill="#F2B544" />
    </svg>
  );
}

// The mark with the "EduCatalyst" wordmark. `size` is the mark's height in pixels.
// With `href`, the logo is a link (the home page of the current portal).
export function Logo({ size = 32, wordmark = true, href, className = "" }: {
  size?: number;
  wordmark?: boolean;
  href?: string;
  className?: string;
}) {
  const content = (
    <>
      <LogoMark size={size} title={wordmark ? undefined : "EduCatalyst"} />
      {wordmark && <span style={{ fontSize: Math.round(size * 0.66) }}>EduCatalyst</span>}
    </>
  );
  if (href) {
    return (
      <Link href={href} className={`logo ${className}`} aria-label={wordmark ? undefined : "EduCatalyst home"}>
        {content}
      </Link>
    );
  }
  return <span className={`logo ${className}`}>{content}</span>;
}
