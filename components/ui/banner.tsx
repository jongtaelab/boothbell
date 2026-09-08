/**
 * 상단 배너 — 오프라인·한도·경고.
 * 문구는 "무엇을 하라"까지 쓴다. "오류가 발생했습니다"만 쓰지 않는다.
 * → design/06-states.md §5.1
 */
import { cn } from "@/lib/cn";
import { AlertTriangle, Info, WifiOff } from "lucide-react";

type Tone = "warn" | "info" | "offline" | "danger";

const STYLE: Record<Tone, string> = {
  warn:    "bg-warn-bg border-warn-line text-warn",
  info:    "bg-brand-50 border-brand-200 text-brand-700",
  offline: "bg-warn-bg border-warn-line text-warn",
  danger:  "bg-danger-bg border-danger-line text-danger",
};
const ICON = { warn: AlertTriangle, info: Info, offline: WifiOff, danger: AlertTriangle };

export function Banner({ tone = "info", className, children }: {
  tone?: Tone; className?: string; children: React.ReactNode;
}) {
  const Icon = ICON[tone];
  return (
    <div role="status" className={cn("flex items-start gap-[10px] rounded-lg border p-[14px] text-sm leading-relaxed", STYLE[tone], className)}>
      <Icon size={18} className="mt-px shrink-0" aria-hidden />
      <div className="flex-1">{children}</div>
    </div>
  );
}
