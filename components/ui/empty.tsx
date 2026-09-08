/**
 * 빈 상태.
 * 화면이 비어 보이는 순간을 만들지 않는다. 문구는 design/06-states.md §4 표를 따른다.
 */
import type { LucideIcon } from "lucide-react";

export function EmptyState({ icon: Icon, title, description, action }: {
  icon: LucideIcon; title: string; description?: string; action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="flex size-[88px] items-center justify-center rounded-full bg-ink-50">
        <Icon size={40} strokeWidth={1.8} className="text-ink-400" aria-hidden />
      </div>
      <h2 className="mt-6 text-xl font-bold text-ink-900">{title}</h2>
      {description && <p className="mt-[9px] max-w-[340px] text-[15px] leading-relaxed text-ink-500">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
