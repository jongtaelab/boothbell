/**
 * 버튼.
 * 최소 터치 영역 48×48. B1 주요 액션은 56px 높이에 카드 폭 전체.
 * → design/04-layout.md §2
 */
import { cn } from "@/lib/cn";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "outline" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-600 active:bg-brand-800 disabled:bg-ink-100 disabled:text-ink-400",
  outline: "bg-white border border-brand-700 text-brand-700 hover:bg-brand-50 disabled:border-ink-200 disabled:text-ink-400",
  ghost:   "bg-white border border-ink-200 text-ink-800 hover:border-ink-300 disabled:text-ink-400",
  danger:  "bg-danger text-white hover:opacity-90 disabled:bg-ink-100 disabled:text-ink-400",
};
const SIZE: Record<Size, string> = {
  sm: "h-9 px-3 text-[13px] rounded-md",
  md: "h-12 px-4 text-[15px] rounded-md",
  lg: "h-14 px-6 text-base rounded-md",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** 요청 중. 폭이 고정되어 레이아웃이 튀지 않는다. */
  loading?: boolean;
  loadingText?: string;
}

export function Button({
  variant = "primary", size = "md", loading = false,
  loadingText = "처리 중", className, children, disabled, ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-semibold",
        "transition-colors disabled:cursor-not-allowed",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700",
        VARIANT[variant], SIZE[size], className,
      )}
    >
      {loading ? loadingText : children}
    </button>
  );
}
