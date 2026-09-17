import "server-only";

import { sql } from "drizzle-orm";
import { boothContext, type ResolvedSession } from "@/lib/auth";
import { DomainError } from "@/lib/db/context";
import { withBooth } from "@/lib/db/tx";
import { todayInSeoul } from "@/lib/billing/period";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export async function changeSubscriptionStartDate(
  session: ResolvedSession,
  input: { startDate: string; confirmedElapsed: boolean },
) {
  if (session.role !== "owner") throw new DomainError("대표 계정만 시작일을 바꿀 수 있습니다.", { code: "FORBIDDEN", status: 403 });
  if (!DATE_ONLY.test(input.startDate)) throw new DomainError("시작일을 다시 확인해 주세요.", { code: "INVALID_START_DATE" });
  const today = todayInSeoul();
  if (input.startDate < today) throw new DomainError("지난 날짜로는 바꿀 수 없습니다.", { code: "START_DATE_PAST" });
  if (input.startDate === today && !input.confirmedElapsed) {
    throw new DomainError("오늘로 바꾸면 이미 지난 시간도 이용 기간에 포함됩니다. 확인 후 다시 시도해 주세요.", { code: "TODAY_CONFIRM_REQUIRED" });
  }

  try {
    const rows = await withBooth(boothContext(session), (tx) => tx.execute(sql`
      SELECT * FROM change_scheduled_subscription_start(${input.startDate}::date)
    `));
    const row = (rows as unknown as { subscription_id: string; period_start: string; period_end: string }[])[0];
    if (!row) throw new DomainError("이용권 날짜를 바꾸지 못했습니다.", { code: "CHANGE_FAILED" });
    return row;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    const messages: string[] = [];
    let current: unknown = error;
    while (current instanceof Error) {
      messages.push(current.message);
      current = current.cause;
    }
    const message = messages.join(" ");
    if (message.includes("시작 전 이용권") || message.includes("영업이나 주문") || message.includes("지난 날짜") || message.includes("대표 계정")) {
      throw new DomainError(message.split("\n")[0]!, { code: "START_DATE_CHANGE_BLOCKED", status: 409 });
    }
    throw error;
  }
}
