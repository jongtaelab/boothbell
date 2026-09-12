import "server-only";

import type { ClientMeta, ResolvedSession } from "@/lib/auth";
import { accountAccess, boothContext } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { businessDay } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { assertAuthorized } from "@/lib/policy";

export async function openBusinessDay(
  session: ResolvedSession,
  input: { serviceDate: string; openingCash: number },
  meta?: ClientMeta,
) {
  assertAuthorized(accountAccess(session), "business-day.open");
  return withBooth(boothContext(session), async (tx) => {
    const result = await businessDay.openBusinessDay(tx, { ...input, openedBy: session.accountId });
    await writeAudit(tx, {
      actor: boothContext(session), action: "business_day.opened", targetType: "business_day", targetId: result.day.id,
      after: { serviceDate: result.day.serviceDate, openingCash: result.day.openingCash, reopened: result.reopened }, meta,
    });
    return result;
  });
}

export async function closeBusinessDay(
  session: ResolvedSession,
  input: { countedCash: number; cashNote?: string },
  meta?: ClientMeta,
) {
  assertAuthorized(accountAccess(session), "business-day.close");
  return withBooth(boothContext(session), async (tx) => {
    const result = await businessDay.closeBusinessDay(tx, { ...input, closedBy: session.accountId });
    await writeAudit(tx, {
      actor: boothContext(session), action: "business_day.closed", targetType: "business_day", targetId: result.day.id,
      before: { status: "open" },
      after: {
        status: "closed",
        cancelledPending: result.cancelledPending,
        cashSales: result.cashSales,
        cashRefunds: result.cashRefunds,
        expectedCash: result.expectedCash,
        countedCash: result.day.countedCash,
        difference: result.difference,
      },
      reason: input.cashNote,
      meta,
    });
    return result;
  });
}
