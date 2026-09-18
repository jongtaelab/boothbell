/**
 * 공모전 심사 부스 하루 영업 — DB 없이 테스트하는 규칙.
 * 결정: claude/in-progress/2026-09-18_공모전_심사용_계정_안내창/06_자동_영업_계획.md
 */
import { createHash } from "node:crypto";

export const OPEN_AT = "10:00";
export const OPENING_CASH = 50_000;
/** 심사위원이 직접 입금 확인부터 눌러 볼 결제 대기 주문 수 */
export const KEEP_PENDING = 4;
export const DAILY_ORDERS = 12;
const MIN = 60_000;

export const seoulDate = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
export const kstAt = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);

/** 지난 영업일의 마감 시각 — 그날 23:30, 아직 안 지났으면 지금 10분 전. 미래를 쓰지 않는다 */
export function closeTimeFor(serviceDate: string, now: Date): Date {
  const planned = kstAt(serviceDate, "23:30");
  const latest = new Date(now.getTime() - 10 * MIN);
  return planned < latest ? planned : latest;
}

/** 오늘 영업 시작 — 오전 10시, 지금이 10:30 전이면 30분 전. 전날 마감보다 뒤 */
export function openTimeFor(today: string, now: Date, closedAt: Date | null): Date {
  let at = now.getTime() >= kstAt(today, "10:30").getTime() ? kstAt(today, OPEN_AT) : new Date(now.getTime() - 30 * MIN);
  if (closedAt && at <= closedAt) at = new Date(closedAt.getTime() + MIN);
  return at;
}

/** 주문 시각 — 영업 시작 10분 뒤부터 실행 3분 전까지 고르게(순서대로). 창이 없으면 빈 배열 */
export function orderTimes(openedAt: Date, now: Date, count: number, jitter: (max: number) => number): Date[] {
  const from = openedAt.getTime() + 10 * MIN;
  const to = now.getTime() - 3 * MIN;
  if (to <= from || count < 1) return [];
  const step = (to - from) / count;
  return Array.from({ length: count }, (_, i) => new Date(Math.round(from + step * i + jitter(Math.max(1, Math.floor(step * 0.6))))));
}

/** 같은 부스·날짜·순번이면 같은 UUID — 같은 날 다시 돌아도 주문이 두 벌 생기지 않는다 */
export function dailyOrderKey(boothId: string, serviceDate: string, index: number): string {
  const b = createHash("sha256").update(`boothbell-review-daily|${boothId}|${serviceDate}|${index}`).digest();
  b[6] = (b[6]! & 0x0f) | 0x50;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.subarray(0, 16).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** 오래된 순서 목록에 목표 상태를 붙인다 — 최신 KEEP_PENDING 건 결제 대기, 그 앞 2건 조리 중, 1건 결제 확인, 나머지 완료 */
export function targetStatuses(count: number): ("PENDING" | "PAID" | "PREPARING" | "COMPLETED")[] {
  return Array.from({ length: count }, (_, i) => {
    const fromNewest = count - 1 - i;
    if (fromNewest < KEEP_PENDING) return "PENDING";
    const rank = fromNewest - KEEP_PENDING;
    return rank < 2 ? "PREPARING" : rank < 3 ? "PAID" : "COMPLETED";
  });
}

/** 현금 손님은 1만 원 단위로 올려 낸다 */
export const cashReceivedFor = (total: number) => Math.ceil(total / 10_000) * 10_000;
