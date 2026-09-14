/**
 * 상태 배지.
 * 완료는 초록이 아니라 회색이다 — 브랜드색과 충돌한다. (D-034)
 * PAID 와 PREPARING 은 배지 + 버튼 두 축으로 구분한다. (D-054)
 * 주문 상태별 톤: PENDING=warn · PAID=waiting · PREPARING=cooking · COMPLETED=done · CANCELLED=danger
 */
import { cn } from "@/lib/cn";

type Tone = "waiting" | "cooking" | "done" | "warn" | "danger" | "neutral";

const TONE: Record<Tone, string> = {
  waiting: "bg-ink-50 border-ink-200 text-ink-600",     // 조리 대기 (PAID)
  cooking: "bg-ok-bg border-ok-line text-brand-700",    // 조리 중 (PREPARING)
  done:    "bg-done-bg border-done-line text-done",     // 완료 — 회색
  warn:    "bg-warn-bg border-warn-line text-warn",
  danger:  "bg-danger-bg border-danger-line text-danger",
  neutral: "bg-ink-50 border-ink-200 text-ink-600",
};

export function Badge({ tone = "neutral", className, children }: {
  tone?: Tone; className?: string; children: React.ReactNode;
}) {
  return (
    <span className={cn(
      "inline-flex h-[22px] shrink-0 items-center rounded-full border px-[9px] text-xs font-semibold",
      TONE[tone], className,
    )}>{children}</span>
  );
}
