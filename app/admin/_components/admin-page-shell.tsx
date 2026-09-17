import { cn } from "@/lib/cn";

export function AdminPageShell({
  title,
  description,
  eyebrow,
  status,
  actions,
  children,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  eyebrow?: string;
  status?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main className={cn("mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 sm:py-8", className)}>
      <div className="flex flex-col gap-4 border-b border-ink-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          {eyebrow && <p className="text-xs font-bold tracking-wide text-brand-700">{eyebrow}</p>}
          <h1 className="mt-1 text-2xl font-black tracking-tight text-ink-900 sm:text-3xl">{title}</h1>
          {description && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-600">{description}</p>}
        </div>
        {(status || actions) && (
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {status}
            {actions}
          </div>
        )}
      </div>
      {children}
    </main>
  );
}
