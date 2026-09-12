"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { KioskStatus } from "@/lib/kiosk/view";

/** 한 요청이 끝난 뒤 다음 요청. 오류 때 마지막 화면 유지, 최대 30초 backoff. */
export function useKioskStatus(
  mode: "order" | "display",
  options: {
    menu?: boolean;
    orderId?: string;
    interval?: number;
    enabled?: boolean;
  } = {},
) {
  const [status, setStatus] = useState<KioskStatus | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const router = useRouter();
  const reload = useRef<() => void>(() => {});
  const { menu = false, orderId, interval = 2000, enabled = true } = options;
  useEffect(() => {
    if (!enabled) return;
    let stopped = false,
      busy = false,
      timer: ReturnType<typeof setTimeout>,
      failures = 0,
      lastMenu = 0;
    let controller: AbortController | null = null;
    const tick = async () => {
      clearTimeout(timer);
      if (stopped || busy) return;
      if (!navigator.onLine || (mode !== "display" && document.hidden)) {
        setDisconnected(!navigator.onLine);
        timer = setTimeout(tick, interval);
        return;
      }
      busy = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 10_000);
      const includeMenu = menu && Date.now() - lastMenu >= 30_000;
      const query = new URLSearchParams();
      if (includeMenu) query.set("menu", "1");
      if (orderId) query.set("order", orderId);
      try {
        const response = await fetch(`/k/status?${query}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) {
          stopped = true;
          router.replace("/k/pair");
          return;
        }
        if (!response.ok) throw new Error("unavailable");
        const next: KioskStatus = await response.json();
        if (stopped) return;
        if (next.mode !== mode) {
          stopped = true;
          router.replace(next.mode === "display" ? "/k/display" : "/k/menu");
          return;
        }
        setStatus((previous) => ({
          ...next,
          items: next.items ?? previous?.items,
        }));
        setDisconnected(false);
        failures = 0;
        if (includeMenu) lastMenu = Date.now();
      } catch {
        if (!stopped) {
          setDisconnected(true);
          failures += 1;
        }
      } finally {
        clearTimeout(timeout);
        busy = false;
        if (!stopped)
          timer = setTimeout(tick, Math.min(interval * 2 ** failures, 30_000));
      }
    };
    reload.current = () => {
      lastMenu = 0;
      void tick();
    };
    const resume = () => {
      if (!document.hidden) void tick();
    };
    timer = setTimeout(tick, interval);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [mode, menu, orderId, interval, enabled, router]);
  return { status, disconnected, reload: () => reload.current() };
}
