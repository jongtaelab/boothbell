"use client";

import { cn } from "@/lib/cn";

export type Segment<T extends string> = {
  value: T;
  label: string;
  count?: number;
  danger?: boolean;
};

export function SegmentControl<T extends string>({ value, onChange, items, label }: {
  value: T;
  onChange: (value: T) => void;
  items: readonly Segment<T>[];
  label: string;
}) {
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <div role="tablist" aria-label={label} className="flex min-w-max gap-2">
        {items.map((item) => {
          const active = value === item.value;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.value)}
              className={cn(
                "touch inline-flex h-11 items-center justify-center gap-1.5 rounded-md border px-4 text-sm font-semibold transition-colors",
                active
                  ? "border-brand-700 bg-brand-700 text-white"
                  : "border-ink-200 bg-white text-ink-600 hover:border-ink-300",
              )}
            >
              {item.label}
              {item.count != null && item.count > 0 && (
                <span className={cn(
                  "tnum min-w-5 rounded-full px-1.5 py-0.5 text-xs",
                  active ? "bg-white/20 text-white" : item.danger ? "bg-danger-bg text-danger" : "bg-ink-50 text-ink-600",
                )}>
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
