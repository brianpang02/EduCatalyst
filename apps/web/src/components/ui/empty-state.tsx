// A calm dashed panel for "nothing here yet", with at most one main action.
export function EmptyState({ icon, title, body, action, headingLevel = 2, className = "" }: {
  icon?: React.ReactNode;
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={`empty-panel ${className}`}>
      {icon && <span className="empty-panel-icon" aria-hidden>{icon}</span>}
      <Heading>{title}</Heading>
      {body && <p>{body}</p>}
      {action && <div className="empty-panel-action">{action}</div>}
    </div>
  );
}
