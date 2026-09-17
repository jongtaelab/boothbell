import { cn } from "@/lib/cn";

export function PageShell({ children, className, wide = false }: {
  children: React.ReactNode;
  className?: string;
  wide?: boolean;
}) {
  return (
    <main className={cn(
      "mx-auto w-full px-4 py-6 sm:px-6 sm:py-8 lg:px-8",
      wide ? "max-w-[1120px]" : "max-w-[820px]",
      className,
    )}>
      {children}
    </main>
  );
}
export function PageHeader({ eyebrow, title, description, action }: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex items-start justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-bold tracking-[.05em] text-brand-700">{eyebrow}</p>}
        <h1 className={cn("text-2xl font-bold leading-[1.3] text-ink-900", eyebrow && "mt-1")}>{title}</h1>
        {description && <p className="mt-2 text-[15px] leading-relaxed text-ink-600">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}
