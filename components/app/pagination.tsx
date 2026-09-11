"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

export function Pagination({ page, pages, onChange }: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  if (pages <= 1) return null;
  const first = Math.max(1, Math.min(page - 2, pages - 4));
  const visible = Array.from({ length: Math.min(5, pages) }, (_, index) => first + index);

  return (
    <nav aria-label="페이지" className="mt-6 flex items-center justify-center gap-2">
      <button type="button" className="touch flex size-10 items-center justify-center rounded-md border border-ink-200 bg-white disabled:text-ink-300" disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="이전 페이지">
        <ChevronLeft size={20} aria-hidden />
      </button>
      {visible.map((number) => (
        <button
          key={number}
          type="button"
          aria-current={number === page ? "page" : undefined}
          onClick={() => onChange(number)}
          className={cn(
            "touch tnum flex size-10 items-center justify-center rounded-md text-sm font-semibold",
            number === page ? "bg-brand-700 text-white" : "border border-ink-200 bg-white text-ink-700",
          )}
        >
          {number}
        </button>
      ))}
      <button type="button" className="touch flex size-10 items-center justify-center rounded-md border border-ink-200 bg-white disabled:text-ink-300" disabled={page === pages} onClick={() => onChange(page + 1)} aria-label="다음 페이지">
        <ChevronRight size={20} aria-hidden />
      </button>
    </nav>
  );
}
