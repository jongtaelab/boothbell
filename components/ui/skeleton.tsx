/**
 * 스켈레톤.
 * 실제 예상 개수만큼 띄운다 (B1 은 3장). 최소 200ms — 더 빠르면 깜빡임만 남는다.
 * → design/06-states.md §3.1
 */
import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-sm bg-ink-100", className)} />;
}

export function OrderCardSkeleton() {
  return (
    <div className="rounded-lg border border-ink-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-16" />
        <Skeleton className="h-[22px] w-[86px]" />
      </div>
      <Skeleton className="mt-[10px] h-4 w-3/5" />
      <div className="mt-[14px] flex gap-2">
        <Skeleton className="h-11 flex-1" />
        <Skeleton className="h-11 w-[88px]" />
      </div>
    </div>
  );
}
