import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import {
  account, booth, businessDay, menuItem, order, passwordReset, session, subscription, withdrawalRequest,
} from "@/lib/db/schema";
import { accountAccess, boothContext, type ResolvedSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit/write";
import { authorize } from "@/lib/policy";
import { verifyPassword } from "@/lib/auth/password";
import { hashToken, newToken } from "@/lib/auth/token";
import { withBooth } from "@/lib/db/tx";
import { withdrawalSystem } from "./system";

const GRACE_MS = 7 * 24 * 60 * 60 * 1000;
export type WithdrawalErrorCode =
  | "DISABLED" | "FORBIDDEN" | "INVALID_CONFIRMATION" | "INVALID_PASSWORD" | "LAST_OWNER" | "OWNER_REMAINS"
  | "OPEN_BUSINESS_DAY" | "ACTIVE_ORDER" | "PENDING_REFUND" | "LINKED_SUBSCRIPTION"
  | "EXTERNAL_FILE" | "DUPLICATE" | "EXPIRED" | "NOT_FOUND" | "PURGE_FAILED";
export type WithdrawalResult =
  | { ok: true; requestId: string; purgeAt: Date; recoveryToken?: string }
  | { ok: false; code: WithdrawalErrorCode; error: string };

const errors: Record<WithdrawalErrorCode, string> = {
  DISABLED: "운영 환경의 탈퇴 기능은 삭제 원장과 복구 절차가 마련될 때까지 비활성화되어 있습니다.",
  FORBIDDEN: "탈퇴를 요청할 권한이 없습니다.",
  INVALID_CONFIRMATION: "확인 문구가 올바르지 않습니다.", INVALID_PASSWORD: "현재 비밀번호가 올바르지 않습니다.",
  LAST_OWNER: "마지막 소유자는 계정만 탈퇴할 수 없습니다. 부스 전체 탈퇴를 선택해 주세요.",
  OWNER_REMAINS: "다른 소유자가 남아 있을 때만 계정 탈퇴를 할 수 있습니다.",
  OPEN_BUSINESS_DAY: "영업 중인 날짜를 먼저 마감해 주세요.", ACTIVE_ORDER: "처리 중인 주문을 먼저 완료하거나 취소해 주세요.",
  PENDING_REFUND: "완료되지 않은 환불이 있습니다.", LINKED_SUBSCRIPTION: "연결된 구독을 먼저 해지해 주세요.",
  EXTERNAL_FILE: "외부 이미지 삭제 수단이 없어 안전한 탈퇴를 진행할 수 없습니다.",
  DUPLICATE: "이미 진행 중인 탈퇴 요청이 있습니다.", EXPIRED: "복구 가능 기간이 지났습니다.", NOT_FOUND: "복구할 탈퇴 요청을 찾을 수 없습니다.",
  PURGE_FAILED: "영구 삭제를 완료하지 못했습니다. 데이터는 잠긴 상태이며 자동으로 다시 처리됩니다.",
};
const fail = (code: WithdrawalErrorCode): WithdrawalResult => ({ ok: false, code, error: errors[code] });

function enabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.WITHDRAWAL_PRODUCTION_ENABLED === "true";
}

export async function requestWithdrawal(
  s: ResolvedSession,
  input: { password: string; scope: "account" | "booth"; mode: "grace" | "immediate"; confirmation: string; boothName?: string },
): Promise<WithdrawalResult> {
  if (!enabled()) return fail("DISABLED");
  if (input.confirmation.normalize("NFKC").trim() !== "탈퇴") return fail("INVALID_CONFIRMATION");
  // 화면을 숨기는 것은 권한이 아니다. 서버 정책을 DB 에 닿기 전에 확인한다.
  const permission = authorize(accountAccess(s), "account.withdraw");
  if (!permission.allowed) return { ok: false, code: "FORBIDDEN", error: permission.reason };

  const snapshot = await withBooth({ type: "account", boothId: s.boothId, accountId: s.accountId, role: s.role }, async (tx) => {
    const [row] = await tx.select({ passwordHash: account.passwordHash, name: booth.name }).from(account)
      .innerJoin(booth, eq(booth.id, account.boothId)).where(eq(account.id, s.accountId)).limit(1);
    return row;
  });
  if (!snapshot || !(await verifyPassword(input.password, snapshot.passwordHash))) return fail("INVALID_PASSWORD");
  if (input.scope === "booth" && (s.role !== "owner" || input.boothName?.trim() !== snapshot.name)) return fail("INVALID_CONFIRMATION");

  try {
    const result = await withBooth({ type: "account", boothId: s.boothId, accountId: s.accountId, role: s.role }, async (tx) => {
      const locked = await tx.execute(sql`SELECT password_hash, role FROM account WHERE id = ${s.accountId} FOR UPDATE`);
      const current = (locked as unknown as { password_hash: string; role: string }[])[0];
      if (!current || current.password_hash !== snapshot.passwordHash) return fail("INVALID_PASSWORD");
      const owners = await tx.select({ id: account.id }).from(account).where(and(eq(account.boothId, s.boothId), eq(account.role, "owner")));
      if (input.scope === "account" && current.role === "owner" && owners.length < 2) return fail("LAST_OWNER");
      if (input.scope === "booth" && current.role !== "owner") return fail("OWNER_REMAINS");

      if (input.scope === "booth") {
        const [open] = await tx.select({ id: businessDay.id }).from(businessDay).where(and(eq(businessDay.boothId, s.boothId), sql`${businessDay.closedAt} is null`)).limit(1);
        if (open) return fail("OPEN_BUSINESS_DAY");
        const [active] = await tx.select({ id: order.id }).from(order).where(and(eq(order.boothId, s.boothId), sql`${order.status} in ('PENDING','PAID','PREPARING')`)).limit(1);
        if (active) return fail("ACTIVE_ORDER");
        const [refund] = await tx.select({ id: order.id }).from(order).where(and(eq(order.boothId, s.boothId), eq(order.status, "CANCELLED"), sql`coalesce(${order.refundAmount}, 0) > 0`, eq(order.refundDone, false))).limit(1);
        if (refund) return fail("PENDING_REFUND");
        const [linked] = await tx.select({ id: subscription.id }).from(subscription).where(and(eq(subscription.boothId, s.boothId), sql`${subscription.providerRef} is not null`, sql`${subscription.status} in ('active','grace')`)).limit(1);
        if (linked) return fail("LINKED_SUBSCRIPTION");
        const [image] = await tx.select({ id: menuItem.id }).from(menuItem).where(and(eq(menuItem.boothId, s.boothId), sql`${menuItem.imageUrl} is not null`)).limit(1);
        const [boothImage] = await tx.select({ id: booth.id }).from(booth).where(and(eq(booth.id, s.boothId), sql`${booth.qrImageUrl} is not null`)).limit(1);
        if (image || boothImage) return fail("EXTERNAL_FILE");
      }

      const token = input.mode === "grace" ? newToken() : undefined;
      const purgeAt = input.mode === "grace" ? new Date(Date.now() + GRACE_MS) : new Date();
      const [created] = await tx.insert(withdrawalRequest).values({
        scope: input.scope, mode: input.mode, accountId: s.accountId, boothId: s.boothId,
        previousBoothStatus: s.boothStatus, purgeAt, recoveryTokenHash: token ? hashToken(token) : null, idempotencyKey: randomUUID(),
      }).returning({ id: withdrawalRequest.id });
      if (!created) throw new Error("withdrawal_insert_failed");
      await writeAudit(tx, {
        actor: boothContext(s), action: "withdrawal.requested",
        targetType: input.scope, targetId: input.scope === "account" ? s.accountId : s.boothId,
        after: { requestId: created.id, mode: input.mode, purgeAt: purgeAt.toISOString() },
      });
      await tx.execute(sql`SELECT set_config('app.account_withdrawal', 'on', true)`);
      await tx.update(account).set({ deletionRequestedAt: sql`now()`, deletionScheduledAt: purgeAt })
        .where(input.scope === "booth" ? eq(account.boothId, s.boothId) : eq(account.id, s.accountId));
      if (input.scope === "booth") await tx.update(booth).set({ status: "deleting" }).where(eq(booth.id, s.boothId));
      await tx.update(session).set({ revokedAt: sql`now()` }).where(input.scope === "booth" ? eq(session.boothId, s.boothId) : eq(session.accountId, s.accountId));
      await tx.delete(passwordReset).where(input.scope === "booth" ? eq(passwordReset.boothId, s.boothId) : eq(passwordReset.accountId, s.accountId));
      return { ok: true, requestId: created.id, purgeAt, recoveryToken: token } as const;
    });
    if (result.ok && input.mode === "immediate") {
      await processDueWithdrawals(20);
      const completed = await withdrawalSystem("processDue", async (tx) => {
        const rows = await tx.execute(sql`SELECT status FROM withdrawal_request WHERE id=${result.requestId}`);
        return (rows as unknown as { status: string }[])[0]?.status === "completed";
      });
      if (!completed) return fail("PURGE_FAILED");
    }
    return result;
  } catch (e) {
    const cause = e as { cause?: { code?: string }; code?: string };
    return (cause.cause?.code ?? cause.code) === "23505" ? fail("DUPLICATE") : Promise.reject(e);
  }
}

export async function getWithdrawalStatus(s: ResolvedSession) {
  return withBooth({ type: "account", boothId: s.boothId, accountId: s.accountId, role: s.role }, async (tx) => {
    const [row] = await tx.select({ id: withdrawalRequest.id, scope: withdrawalRequest.scope, status: withdrawalRequest.status, purgeAt: withdrawalRequest.purgeAt })
      .from(withdrawalRequest).where(eq(withdrawalRequest.accountId, s.accountId)).limit(1);
    return row ?? null;
  });
}

export async function restoreWithdrawal(token: string, password: string): Promise<WithdrawalResult> {
  if (!enabled()) return fail("DISABLED");
  const tokenHash = hashToken(token);
  const snapshot = await withdrawalSystem("restore", async (tx) => {
    const rows = await tx.execute(sql`SELECT wr.id, wr.account_id, wr.booth_id, wr.purge_at, a.password_hash
      FROM withdrawal_request wr JOIN account a ON a.id = wr.account_id
      WHERE wr.recovery_token_hash = ${tokenHash} AND wr.status = 'pending' LIMIT 1`);
    return (rows as unknown as { id: string; account_id: string; booth_id: string; purge_at: Date; password_hash: string }[])[0];
  });
  if (!snapshot) return fail("NOT_FOUND");
  if (new Date(snapshot.purge_at).getTime() <= Date.now()) return fail("EXPIRED");
  if (!(await verifyPassword(password, snapshot.password_hash))) return fail("INVALID_PASSWORD");
  return withdrawalSystem("restore", async (tx) => {
    const rows = await tx.execute(sql`SELECT * FROM withdrawal_request WHERE id = ${snapshot.id} AND status = 'pending' FOR UPDATE`);
    const req = (rows as unknown as { id: string; scope: "account" | "booth"; previous_booth_status: string; purge_at: Date }[])[0];
    if (!req || new Date(req.purge_at).getTime() <= Date.now()) return fail("EXPIRED");
    await tx.execute(sql`UPDATE account SET deletion_requested_at = NULL, deletion_scheduled_at = NULL WHERE ${req.scope === "booth" ? sql`booth_id = ${snapshot.booth_id}` : sql`id = ${snapshot.account_id}`}`);
    if (req.scope === "booth") await tx.execute(sql`UPDATE booth SET status = ${req.previous_booth_status}::booth_status WHERE id = ${snapshot.booth_id}`);
    await tx.execute(sql`UPDATE withdrawal_request SET status = 'cancelled', cancelled_at = now(), recovery_token_hash = NULL, updated_at = now() WHERE id = ${req.id}`);
    return { ok: true, requestId: req.id, purgeAt: new Date(req.purge_at) };
  });
}

export async function processDueWithdrawals(limit = 20): Promise<number> {
  let completed = 0;
  // 이번 실행에서 이미 실패한 요청은 다시 고르지 않는다. 계속 실패하는 요청 하나가
  // purge_at 이 가장 빨라 매번 먼저 뽑히면 뒤의 요청이 영영 처리되지 않았다 (2026-09-15).
  // 기준 시각은 DB 시계 — updated_at 도 DB 가 쓴다 (앱 서버 시계가 앞서면 방금 실패한 요청을 다시 고른다)
  const runStartedAt = await withdrawalSystem("processDue", async (tx) => {
    const rows = await tx.execute(sql`SELECT clock_timestamp()::text AS at`);
    return (rows as unknown as { at: string }[])[0]!.at;
  });
  for (let i = 0; i < limit; i++) {
    const req = await withdrawalSystem("processDue", async (tx) => {
      const rows = await tx.execute(sql`WITH candidate AS (
        SELECT id FROM withdrawal_request
        WHERE purge_at <= now()
          AND (status = 'pending' OR (status = 'failed' AND updated_at < ${runStartedAt}::timestamptz))
        ORDER BY purge_at LIMIT 1 FOR UPDATE SKIP LOCKED
      ) UPDATE withdrawal_request wr SET status='processing', attempts=attempts+1,
        last_error_code=NULL, updated_at=now() FROM candidate WHERE wr.id=candidate.id
        RETURNING wr.id, wr.scope, wr.account_id, wr.booth_id`);
      return (rows as unknown as { id: string; scope: "account" | "booth"; account_id: string; booth_id: string }[])[0];
    });
    if (!req) break;
    try {
      const outcome = await withdrawalSystem("processDue", async (tx): Promise<"completed" | "last_owner"> => {
        if (req.scope === "account") {
          // 요청할 때는 다른 owner 가 있었어도 그 사이 그 owner 도 탈퇴했을 수 있다. 지우기 직전에 같은 트랜잭션에서
          // 부스 행을 잠그고 다시 본다 — 같은 부스의 두 owner 삭제가 동시에 돌아도 한쪽만 통과한다 (W9-4 · G-4)
          await tx.execute(sql`SELECT id FROM booth WHERE id = ${req.booth_id} FOR UPDATE`);
          const rows = await tx.execute(sql`SELECT a.role,
              (SELECT count(*) FROM account o WHERE o.booth_id = a.booth_id AND o.role = 'owner' AND o.id <> a.id)::int AS other_owners
            FROM account a WHERE a.id = ${req.account_id}`);
          const row = (rows as unknown as { role: string; other_owners: number }[])[0];
          if (row?.role === "owner" && row.other_owners === 0) {
            await tx.execute(sql`UPDATE withdrawal_request SET status='failed', last_error_code='LAST_OWNER', updated_at=now() WHERE id=${req.id}`);
            return "last_owner";
          }
        }
        if (req.scope === "booth") {
          // 법정 보존 5년 (11-legal-privacy §4.2). 부스를 지우면 결제·이용권 기록이 함께 사라지므로
          // 지우기 **직전에** 옮겨 둔다. 구매자 개인정보는 옮기지 않는다.
          //  1) 이용권 기간 — 결제 원장이 없던 과거 이용권까지 남긴다
          await tx.execute(sql`INSERT INTO legal_billing_record (withdrawal_request_id, provider, provider_ref, plan, status, period_start, period_end, retention_until)
            SELECT ${req.id}, provider, provider_ref, plan, status::text, period_start, period_end, now() + interval '5 years'
            FROM subscription s WHERE s.booth_id=${req.booth_id} AND s.provider_ref IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM legal_billing_record r
                WHERE r.withdrawal_request_id=${req.id} AND r.provider=s.provider AND r.provider_ref=s.provider_ref)`);
          //  2) 거래 단위 — 얼마를 받았고 얼마를 돌려줬는지 (0016 · 결정 #9 A안)
          await tx.execute(sql`INSERT INTO legal_billing_record
              (withdrawal_request_id, provider, provider_ref, plan, status, period_start, period_end, retention_until,
               kind, amount, currency, merchant_uid, occurred_at)
            SELECT ${req.id}, t.provider, t.provider_event_id,
                   COALESCE(c.plan_key, 'unknown'), t.kind,
                   COALESCE(c.period_start, t.occurred_at), COALESCE(c.period_end, t.occurred_at),
                   now() + interval '5 years',
                   t.kind, t.amount, t.currency, t.merchant_uid, t.occurred_at
            FROM billing_transaction t LEFT JOIN billing_checkout c ON c.id = t.checkout_id
            WHERE t.booth_id=${req.booth_id}
              AND NOT EXISTS (SELECT 1 FROM legal_billing_record r
                WHERE r.withdrawal_request_id=${req.id} AND r.provider=t.provider AND r.provider_ref=t.provider_event_id)`);
        }
        await tx.execute(sql`SELECT redact_withdrawal_audit(${req.account_id}, ${req.booth_id}, ${req.scope === "booth"})`);
        if (req.scope === "booth") await tx.execute(sql`DELETE FROM booth WHERE id=${req.booth_id}`);
        else await tx.execute(sql`DELETE FROM account WHERE id=${req.account_id}`);
        await tx.execute(sql`UPDATE withdrawal_request SET status='completed', completed_at=now(), recovery_token_hash=NULL, updated_at=now() WHERE id=${req.id}`);
        return "completed";
      });
      if (outcome === "completed") completed++;
    } catch {
      await withdrawalSystem("processDue", (tx) => tx.execute(sql`UPDATE withdrawal_request SET status='failed', last_error_code='PURGE_FAILED', updated_at=now() WHERE id=${req.id}`).then(() => undefined));
    }
  }
  return completed;
}
