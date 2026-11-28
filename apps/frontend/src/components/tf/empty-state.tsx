import { cn } from "@/lib/utils";

/**
 * Empty state card: icon well (accent-subtle), title, one line, optional action.
 * `headingLevel` keeps the outline valid: use "h2" when the card sits right under the page h1.
 */
export function EmptyState({
  icon,
  title,
  headingLevel: Heading = "h3",
  children,
  action,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  headingLevel?: "h2" | "h3";
}) {
  return (
    <div className={cn("tf-empty", className)}>
      <div className="tf-empty__art" aria-hidden>
        {icon}
      </div>
      <Heading className="tf-empty__title">{title}</Heading>
      {children && <p className="tf-empty__text">{children}</p>}
      {action}
    </div>
  );
}
