import { and, eq, isNull, lte, sql } from "drizzle-orm";
import { booth, businessDay, notificationOutbox, notifyCounter, order } from "../schema";
import type { Tx } from "../tx";

/** 완료 전이와 같은 트랜잭션에서 정확히 한 번 enqueue한다. 전화번호는 복제하지 않는다. */
export async function enqueueCompleted(tx: Tx, orderId: string): Promise<boolean> {
  const rows = await tx.execute(sql`
    INSERT INTO notification_outbox (booth_id, order_id)
    SELECT booth_id, id FROM "order"
    WHERE id = ${orderId}::uuid AND status = 'COMPLETED'
      AND notify_consent = true AND phone_enc IS NOT NULL AND notify_status = 'pending'
    ON CONFLICT (order_id) DO NOTHING
    RETURNING id
  `);
  return (rows as unknown as unknown[]).length > 0;
}

export type NotificationClaim = {
  outboxId: string;
  orderId: string;
  boothId: string;
  boothName: string;
  serviceDate: string;
  queueNumber: number;
  phoneEnc: string;
  attempt: number;
};

/** 짧은 DB 트랜잭션에서 작업 소유권과 일 한도를 함께 예약한다. */
export async function claimNext(tx: Tx, globalDailyLimit: number): Promise<NotificationClaim | { skipped: true } | null> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:sms:' || (now() at time zone 'Asia/Seoul')::date::text, 0))`);
  await tx.execute(sql`
    WITH stale AS (
      UPDATE notification_outbox SET status = 'failed', claimed_at = NULL, last_error_code = 'STALE_CLAIM'
      WHERE status = 'processing' AND attempts >= 2 AND claimed_at < now() - interval '10 minutes'
      RETURNING order_id
    )
    UPDATE "order" o SET notify_status = 'failed', notified_at = now(), notify_error = 'STALE_CLAIM'
    FROM stale WHERE o.id = stale.order_id
  `);
  await tx.execute(sql`
    UPDATE notification_outbox SET status = 'pending', claimed_at = NULL, next_attempt_at = now()
    WHERE status = 'processing' AND attempts < 2 AND claimed_at < now() - interval '10 minutes'
  `);
  const [candidate] = await tx.select({
    outboxId: notificationOutbox.id,
    orderId: order.id,
    boothId: order.boothId,
    boothName: booth.name,
    serviceDate: order.serviceDate,
    queueNumber: order.queueNumber,
    phoneEnc: order.phoneEnc,
    notifyConsent: order.notifyConsent,
    orderStatus: order.status,
    outboxAttempts: notificationOutbox.attempts,
    notifyEnabled: booth.notifyEnabled,
    boothDailyLimit: booth.notifyDailyLimit,
    phonePurgeAt: businessDay.phonePurgeAt,
    closedAt: businessDay.closedAt,
  }).from(notificationOutbox)
    .innerJoin(order, eq(order.id, notificationOutbox.orderId))
    .innerJoin(booth, eq(booth.id, notificationOutbox.boothId))
    .innerJoin(businessDay, and(eq(businessDay.boothId, order.boothId), eq(businessDay.serviceDate, order.serviceDate)))
    .where(and(eq(notificationOutbox.status, "pending"), lte(notificationOutbox.nextAttemptAt, sql`now()`)))
    .for("update", { skipLocked: true })
    .orderBy(notificationOutbox.nextAttemptAt, notificationOutbox.createdAt)
    .limit(1);
  if (!candidate) return null;

  const validContact = Boolean(candidate.phoneEnc && candidate.notifyConsent && candidate.notifyEnabled
    && candidate.orderStatus === "COMPLETED"
    && (!candidate.closedAt || (candidate.phonePurgeAt && candidate.phonePurgeAt.getTime() > Date.now())));
  if (!validContact) {
    await tx.update(notificationOutbox).set({ status: "skipped", lastErrorCode: "NOT_ELIGIBLE" })
      .where(eq(notificationOutbox.id, candidate.outboxId));
    await tx.update(order).set({ notifyStatus: "skipped", notifiedAt: sql`now()`, notifyError: "NOT_ELIGIBLE" })
      .where(eq(order.id, candidate.orderId));
    return { skipped: true };
  }

  const [global] = await tx.select({ n: sql<number>`coalesce(sum(${notifyCounter.sentCount}), 0)::int` })
    .from(notifyCounter).where(eq(notifyCounter.serviceDate, sql`(now() at time zone 'Asia/Seoul')::date`));
  const [local] = await tx.select({ n: notifyCounter.sentCount }).from(notifyCounter)
    .where(and(eq(notifyCounter.boothId, candidate.boothId), eq(notifyCounter.serviceDate, sql`(now() at time zone 'Asia/Seoul')::date`))).limit(1);
  if (Number(global?.n ?? 0) >= globalDailyLimit || Number(local?.n ?? 0) >= candidate.boothDailyLimit) {
    await tx.update(notificationOutbox).set({ status: "skipped", lastErrorCode: "DAILY_LIMIT" })
      .where(eq(notificationOutbox.id, candidate.outboxId));
    await tx.update(order).set({ notifyStatus: "skipped", notifiedAt: sql`now()`, notifyError: "DAILY_LIMIT" })
      .where(eq(order.id, candidate.orderId));
    return { skipped: true };
  }

  await tx.insert(notifyCounter).values({ boothId: candidate.boothId, serviceDate: sql`(now() at time zone 'Asia/Seoul')::date`, sentCount: 1 })
    .onConflictDoUpdate({
      target: [notifyCounter.boothId, notifyCounter.serviceDate],
      set: { sentCount: sql`${notifyCounter.sentCount} + 1` },
    });
  await tx.update(notificationOutbox).set({
    status: "processing", claimedAt: sql`now()`, attempts: candidate.outboxAttempts + 1,
  }).where(eq(notificationOutbox.id, candidate.outboxId));
  return {
    outboxId: candidate.outboxId,
    orderId: candidate.orderId,
    boothId: candidate.boothId,
    boothName: candidate.boothName,
    serviceDate: candidate.serviceDate,
    queueNumber: candidate.queueNumber,
    phoneEnc: candidate.phoneEnc!,
    attempt: candidate.outboxAttempts + 1,
  };
}

export async function finishAttempt(
  tx: Tx,
  claim: Pick<NotificationClaim, "outboxId" | "orderId" | "attempt">,
  result: { ok: true; messageId: string } | { ok: false; code: string; retryable: boolean },
) {
  if (result.ok) {
    await tx.update(notificationOutbox).set({ status: "sent", sentAt: sql`now()`, providerMessageId: result.messageId, lastErrorCode: null })
      .where(and(eq(notificationOutbox.id, claim.outboxId), eq(notificationOutbox.status, "processing")));
    await tx.update(order).set({ notifyStatus: "sent", notifiedAt: sql`now()`, notifyError: null }).where(eq(order.id, claim.orderId));
    return "sent" as const;
  }
  const retry = result.retryable && claim.attempt < 2;
  await tx.update(notificationOutbox).set({
    status: retry ? "pending" : "failed",
    nextAttemptAt: retry ? sql`now() + interval '1 minute'` : sql`now()`,
    claimedAt: null,
    lastErrorCode: result.code.slice(0, 80),
  }).where(and(eq(notificationOutbox.id, claim.outboxId), eq(notificationOutbox.status, "processing")));
  if (!retry) await tx.update(order).set({ notifyStatus: "failed", notifiedAt: sql`now()`, notifyError: result.code.slice(0, 80) }).where(eq(order.id, claim.orderId));
  return retry ? "retry" as const : "failed" as const;
}
