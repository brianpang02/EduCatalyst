// Grey shapes the size of the content, so pages don't jump as they load.
// Each group is announced once to screen readers as loading.

export function Skeleton({ width = "100%", height = 14, radius, className = "" }: {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  className?: string;
}) {
  return <span className={`skeleton ${className}`} style={{ width, height, borderRadius: radius }} aria-hidden />;
}

function SkeletonGroup({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  return (
    <div className={className} role="status" aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}

// A paragraph of text lines, the last one shorter.
export function SkeletonText({ lines = 3, label = "Loading" }: { lines?: number; label?: string }) {
  return (
    <SkeletonGroup label={label} className="skeleton-stack">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} width={index === lines - 1 && lines > 1 ? "60%" : "100%"} />
      ))}
    </SkeletonGroup>
  );
}

// A page heading: eyebrow, title and a meta line.
export function SkeletonHeader({ label = "Loading" }: { label?: string }) {
  return (
    <SkeletonGroup label={label} className="skeleton-stack">
      <Skeleton width={120} height={12} />
      <Skeleton width="min(420px, 80%)" height={30} radius={8} />
      <Skeleton width="min(280px, 60%)" height={14} />
    </SkeletonGroup>
  );
}

// A grid of cards, such as course cards.
export function SkeletonCards({ count = 3, label = "Loading" }: { count?: number; label?: string }) {
  return (
    <SkeletonGroup label={label} className="skeleton-grid">
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton-card" key={index}>
          <Skeleton width={36} height={36} radius={9} />
          <Skeleton width="80%" height={18} />
          <Skeleton width="50%" />
          <Skeleton height={1} />
          <Skeleton width="65%" />
        </div>
      ))}
    </SkeletonGroup>
  );
}

// A list of rows in one card, such as weeks, materials or students.
export function SkeletonRows({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <SkeletonGroup label={label} className="skeleton-rows">
      {Array.from({ length: rows }, (_, index) => (
        <div className="skeleton-row" key={index}>
          <div className="skeleton-stack" style={{ flex: 1 }}>
            <Skeleton width="30%" height={15} />
            <Skeleton width="55%" height={12} />
          </div>
          <Skeleton width={96} height={32} radius={8} />
        </div>
      ))}
    </SkeletonGroup>
  );
}

// One block, such as a chart or a question card.
export function SkeletonBlock({ height = 160, label = "Loading" }: { height?: number | string; label?: string }) {
  return (
    <SkeletonGroup label={label} className="skeleton-stack">
      <Skeleton height={height} radius={12} />
    </SkeletonGroup>
  );
}
