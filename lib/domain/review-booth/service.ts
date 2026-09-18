import "server-only";

/**
 * 공모전 심사 부스 하루 영업 — Vercel cron 이 하루 한 번(한국 11:30) 부른다.
 *
 * 심사위원이 9/19~25 에 로그인했을 때 "그날 장사"가 보이게 한다:
 *   1) 열린 영업일이 오늘 이전이면 앱 마감 규칙대로 닫는다 (결제 확인·조리 중 → 완료, 결제 대기 → 마감 미결제, 센 현금 = 예상 시재)
 *   2) 오늘 10:00 영업 시작 3) 10:10~실행 직전에 주문 12건 4) 최신 4건 결제 대기 · 2 조리 중 · 1 결제 확인 · 나머지 완료
 * 대상은 SHARED_REVIEW_BOOTH_IDS 부스뿐. 부스가 active 가 아니거나 최근 이용권이 끝났으면 아무것도 하지 않는다 → 이용권 종료(09-30) 이후 자동 종료.
 * 모든 시각은 과거. 문자·결제 없음. 사용자 결정 2026-09-18 (06_자동_영업_계획.md).
 */
import { randomInt } from "node:crypto";
import { writeAudit } from "@/lib/audit";
import type { BoothContext } from "@/lib/db/context";
import { booth, businessDay, reviewBooth } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { parseSharedReviewBoothIds } from "@/lib/policy/shared-review";
import { nextQueueNumber } from "@/lib/queue";
import { latestSubscription } from "@/lib/subscription/repo";
import {
  DAILY_ORDERS, OPENING_CASH, cashReceivedFor, closeTimeFor, dailyOrderKey, openTimeFor, orderTimes, seoulDate, targetStatuses,
} from "./plan";

const REASON = "공모전 심사 부스 하루 영업 (자동)";
const NIL = "00000000-0000-0000-0000-000000000000";
const MIN = 60_000;

export type DailyResult = { boothId: string; skipped?: string; closed?: string; opened?: string; created: number; completedSales: number };

export async function runReviewBoothDaily(now = new Date()): Promise<DailyResult[]> {
  const results: DailyResult[] = [];
  for (const boothId of parseSharedReviewBoothIds(process.env.SHARED_REVIEW_BOOTH_IDS)) {
    results.push(await runForBooth(boothId, now));
  }
  return results;
}

async function runForBooth(boothId: string, now: Date): Promise<DailyResult> {
  const today = seoulDate(now);
  const peek: BoothContext = { type: "account", boothId, accountId: NIL, role: "owner" };
  const info = await withBooth(peek, async (tx) => ({
    booth: await booth.current(tx),
    ownerId: await reviewBooth.ownerAccountId(tx),
    kioskId: await reviewBooth.kioskForAutomation(tx),
    sub: await latestSubscription(tx),
  }));
  const base = { boothId, created: 0, completedSales: 0 };
  if (!info.booth || info.booth.status !== "active") return { ...base, skipped: "BOOTH_INACTIVE" };
  if (!info.sub || info.sub.status !== "active" || info.sub.periodEnd <= now) return { ...base, skipped: "PERIOD_ENDED" };
  if (!info.ownerId) return { ...base, skipped: "NO_OWNER" };
  const owner: BoothContext = { type: "account", boothId, accountId: info.ownerId, role: "owner" };

  // 1) 지난 영업일 마감 · 2) 오늘 시작
  const day = await withBooth(owner, async (tx) => {
    await businessDay.lockOrderIntake(tx);
    let open = await businessDay.getOpenBusinessDay(tx);
    let closedAt: Date | null = null;
    let closed: string | undefined;
    if (open && open.serviceDate < today) {
      closedAt = closeTimeFor(open.serviceDate, now);
      const finished = await reviewBooth.finishForCloseAt(tx, open.serviceDate, closedAt);
      const cancelled = await reviewBooth.cancelPendingAt(tx, open.serviceDate, closedAt);
      const cash = await reviewBooth.cashForClose(tx, open.serviceDate);
      const expected = open.openingCash + cash.sales - cash.refunds;
      await reviewBooth.closeDayAt(tx, open.id, { closedAt, closedBy: info.ownerId!, cash: expected });
      await writeAudit(tx, {
        actor: owner, action: "business_day.closed", targetType: "business_day", targetId: open.id, before: { status: "open" },
        after: { status: "closed", completed: finished.length, cancelledPending: cancelled.length, expectedCash: expected }, reason: REASON,
      });
      closed = open.serviceDate;
      open = null;
    }
    if (open) return { day: open, closed, opened: undefined as string | undefined };
    const opened = await reviewBooth.openDayAt(tx, { serviceDate: today, openedAt: openTimeFor(today, now, closedAt), openedBy: info.ownerId!, openingCash: OPENING_CASH });
    await writeAudit(tx, {
      actor: owner, action: "business_day.opened", targetType: "business_day", targetId: opened.id,
      after: { serviceDate: today, openingCash: OPENING_CASH, reopened: false }, reason: REASON,
    });
    return { day: opened, closed, opened: today };
  });
  if (day.day.serviceDate !== today) return { ...base, closed: day.closed, skipped: "OPEN_DAY_NOT_TODAY" };
  if (!info.kioskId) return { ...base, closed: day.closed, opened: day.opened, skipped: "NO_KIOSK" };

  // 3) 주문 — 주문 키오스크 행위자 (앱 주문과 같은 RLS 경로)
  const kioskCtx: BoothContext = { type: "kiosk", boothId, kioskId: info.kioskId, mode: "order" };
  const times = orderTimes(day.day.openedAt, now, DAILY_ORDERS, (max) => randomInt(0, max));
  // 같은 날 재실행 — 이미 만든 주문은 건너뛴다. 키오스크는 자기 주문만 보이므로 소유자 행위자로 확인한다
  const keys = times.map((_, i) => dailyOrderKey(boothId, today, i));
  const existing = await withBooth(owner, async (tx) => {
    const found = new Set<string>();
    for (const key of keys) if (await reviewBooth.orderKeyExists(tx, key)) found.add(key);
    return found;
  });
  const created = await withBooth(kioskCtx, async (tx) => {
    await businessDay.lockOrderIntake(tx);
    const menu = await reviewBooth.sellableMenu(tx);
    if (!menu.length) return [];
    const out: { id: string; total: number; cash: boolean; at: Date }[] = [];
    for (const [i, at] of times.entries()) {
      const kinds = Math.min(menu.length, randomInt(1, 4));
      const start = randomInt(0, menu.length);
      const lines = Array.from({ length: kinds }, (_, k) => ({ ...menu[(start + k) % menu.length]!, quantity: randomInt(1, 3) }));
      const cash = randomInt(0, 10) >= 7;
      const idempotencyKey = keys[i]!;
      if (existing.has(idempotencyKey)) continue;
      const row = await reviewBooth.insertOrderAt(tx, {
        serviceDate: today, queueNumber: await nextQueueNumber(tx, today), createdAt: at, idempotencyKey,
        paymentMethod: cash ? "cash" : "transfer", lines,
      });
      await writeAudit(tx, {
        actor: kioskCtx, action: "order.created", targetType: "order", targetId: row.id,
        after: { queueNumber: row.queueNumber, totalAmount: row.totalAmount, paymentMethod: cash ? "cash" : "transfer" }, reason: REASON,
      });
      out.push({ id: row.id, total: row.totalAmount, cash, at });
    }
    return out;
  });

  // 4) 진행 — 부스 소유자 행위자
  const targets = targetStatuses(created.length);
  const completedSales = await withBooth(owner, async (tx) => {
    let sales = 0;
    for (const [i, o] of created.entries()) {
      const to = targets[i]!;
      if (to === "PENDING") continue;
      const paidAt = new Date(Math.min(o.at.getTime() + randomInt(2, 7) * MIN, now.getTime() - 2 * MIN));
      const doneAt = new Date(Math.min(paidAt.getTime() + randomInt(6, 16) * MIN, now.getTime() - MIN));
      const moved = await reviewBooth.advanceAt(tx, {
        orderId: o.id, to, paidAt, doneAt, cashReceived: o.cash ? cashReceivedFor(o.total) : null, total: o.total,
      });
      if (!moved) continue;
      await writeAudit(tx, {
        actor: owner, action: "order.status_changed", targetType: "order", targetId: o.id,
        before: { status: "PENDING" }, after: { status: to }, reason: REASON,
      });
      if (to === "COMPLETED") sales += o.total;
    }
    return sales;
  });

  return { ...base, closed: day.closed, opened: day.opened, created: created.length, completedSales };
}
