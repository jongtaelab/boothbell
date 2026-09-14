import { cn } from "@/lib/cn";

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn("rounded-lg border border-ink-200 bg-white", className)}>
      {children}
    </div>
  );
}
