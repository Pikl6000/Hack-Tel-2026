import { cn } from "@/lib/utils";

/** Empty state card: icon well (accent-subtle), title, one line, optional action. */
export function EmptyState({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("tf-empty", className)}>
      <div className="tf-empty__art" aria-hidden>
        {icon}
      </div>
      <h3 className="tf-empty__title">{title}</h3>
      {children && <p className="tf-empty__text">{children}</p>}
      {action}
    </div>
  );
}
