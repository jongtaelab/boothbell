"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { formatTime } from "@/lib/format";

export function AutoRefresh({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(() => new Date());
  const [pending, startTransition] = useTransition();

  const refresh = useCallback(
    () =>
      startTransition(() => {
        router.refresh();
        setLastUpdated(new Date());
      }),
    [router],
  );

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, seconds * 1000);
    return () => window.clearInterval(timer);
  }, [enabled, refresh, seconds]);

  return (
    <div className="flex items-center gap-2 text-xs text-ink-600" role="status" aria-live="polite">
      <span className="hidden sm:inline">{formatTime(lastUpdated)} 갱신</span>
      <Button
        type="button"
        variant="ghost"
        className="min-h-10 px-3"
        disabled={pending}
        onClick={refresh}
        aria-label="운영 현황 지금 갱신"
      >
        <RefreshCw size={16} className={pending ? "animate-spin" : ""} aria-hidden />
        지금 갱신
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="min-h-10 px-3"
        onClick={() => setEnabled((value) => !value)}
        aria-pressed={enabled}
      >
        자동 갱신 {enabled ? "켬" : "끔"}
      </Button>
    </div>
  );
}
