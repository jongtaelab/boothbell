"use client";

import { unavailableMessages, type UnavailableReason } from "@/lib/kiosk/view";
import { useKioskStatus } from "../use-kiosk-status";

type DisplayOrder = {
  id: string;
  queueNumber: number;
  status: "PENDING" | "PAID" | "PREPARING" | "COMPLETED" | "CANCELLED";
  calledAt: Date | null;
};

export function DisplayBoard({
  boothName,
  orders,
  initialBlockedReason,
}: {
  boothName: string;
  orders: DisplayOrder[];
  initialBlockedReason?: UnavailableReason;
}) {
  const { status, disconnected } = useKioskStatus("display");
  const current = status?.calls ?? orders;
  const blocked = status
    ? !status.available &&
      status.reason !== "closed" &&
      status.reason !== "not-open"
      ? status.reason
      : undefined
    : initialBlockedReason;
  if (blocked)
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ink-900 p-6 text-center text-white">
        <h1 className="text-3xl font-bold">
          {unavailableMessages[blocked].title}
        </h1>
        <p className="text-xl text-ink-200">
          {unavailableMessages[blocked].description}
        </p>
      </main>
    );
  const ready = current
    .filter((order) => order.status === "COMPLETED")
    .slice(0, 6);
  const cooking = current
    .filter((order) => order.status === "PREPARING" || order.status === "PAID")
    .slice(0, 12);
  return (
    <main className="flex min-h-dvh flex-col bg-ink-900 p-5 text-white sm:p-8 lg:p-12">
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {ready.length
          ? `준비된 주문 ${ready.map((order) => `${order.queueNumber}번`).join(", ")}`
          : "현재 준비된 주문이 없습니다"}
      </p>
      <header className="flex items-end justify-between gap-4 border-b border-white/15 pb-5">
        <div>
          <p className="text-base font-semibold text-brand-100">{boothName}</p>
          <h1 className="mt-1 text-3xl font-black sm:text-4xl">주문 현황</h1>
        </div>
        <p className="text-sm text-ink-300" aria-live="polite">
          {disconnected
            ? "연결 확인 중 · 마지막 현황"
            : status?.reason === "closed"
              ? "영업 마감 · 마지막 현황"
              : "자동 갱신 중"}
        </p>
      </header>
      <section className="mt-7">
        <h2 className="text-xl font-bold text-brand-100 sm:text-2xl">
          준비됐어요
        </h2>
        {ready.length ? (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {ready.map((order) => (
              <div
                key={order.id}
                className="tnum flex aspect-square items-center justify-center rounded-2xl bg-brand-700 text-6xl font-black shadow-lg sm:text-7xl lg:text-8xl"
              >
                {order.queueNumber}
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-5 rounded-xl border border-white/10 bg-white/5 p-8 text-center text-xl text-ink-300">
            준비된 주문이 나오면 여기에 표시돼요
          </p>
        )}
      </section>
      <section className="mt-10 flex-1">
        <h2 className="text-xl font-bold text-ink-200 sm:text-2xl">
          준비 중이에요
        </h2>
        {cooking.length ? (
          <div className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-12">
            {cooking.map((order) => (
              <div
                key={order.id}
                className="tnum flex aspect-square items-center justify-center rounded-xl border border-white/20 bg-white/10 text-3xl font-bold sm:text-4xl"
              >
                {order.queueNumber}
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-5 text-lg text-ink-400">
            현재 준비 중인 주문이 없어요.
          </p>
        )}
      </section>
      <footer className="mt-8 border-t border-white/10 pt-4 text-center text-sm text-ink-400">
        번호가 보이면 부스에서 주문을 받아 주세요
      </footer>
    </main>
  );
}
