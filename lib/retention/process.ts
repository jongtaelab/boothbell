import "server-only";

/**
 * 보존 기한 파기 — 일 1회 (/api/cron/process-retention).
 *
 * 규칙
 *  1. 대상은 DB 의 기한 조건으로만 고른다. 밖에서 ID 를 받지 않는다.
 *  2. 데이터군마다 작은 batch · 짧은 트랜잭션. 한 군이 실패해도 앞에서 지운 것은 되돌리지 않고 실패 코드만 남긴다.
 *  3. 감사 로그 · 관리자 세션 · 문자 outbox 는 앱 역할이 지울 수 없어 기한이 고정된 전용 함수(drizzle/0014)만 부른다.
 *  4. 미처리 웹훅은 기한이 지나도 지우지 않는다 (잃으면 결제 상태를 복구할 수 없다) — 건수만 돌려준다.
 *  5. 부스 운영 데이터는 통지가 끝나고 기능 플래그가 켜진 때만 지운다 (policy.ts boothPurgeEnabled).
 * → docs/11-legal-privacy.md §4 · docs/10-operations.md §11
 */
import { sql, type SQL } from "drizzle-orm";
import { writeAudit } from "@/lib/audit/write";
import { opsSystem } from "@/lib/ops/system";
import { RETENTION, RETENTION_BATCH, RETENTION_MAX_BATCHES, boothPurgeEnabled } from "./policy";

export type RetentionCounts = {
  sessions: number;
  passwordResets: number;
  emailVerifications: number;
  signupChallenges: number;
  teamInvites: number;
  adminSessions: number;
  adminChallenges: number;
  notificationOutbox: number;
  webhookEvents: number;
  withdrawalLedger: number;
  legalBillingRecords: number;
  auditLogs: number;
  opsLedger: number;
  boothsMarked: number;
  boothsCleared: number;
  boothsPurged: number;
  boothsBlockedStorage: number;
  /** 지우지 않은 것 — 경보 대상 */
  webhookUnprocessedExpired: number;
  boothsWaitingNotice: number;
  failedGroups: number;
};

const days = (n: number) => sql.raw(`interval '${Math.floor(n)} days'`);

/** DELETE ... WHERE id IN (SELECT id ... LIMIT n) 를 batch 가 비거나 상한까지 반복한다 */
async function deleteInBatches(table: string, where: SQL): Promise<number> {
  let total = 0;
  for (let i = 0; i < RETENTION_MAX_BATCHES; i++) {
    const deleted = await opsSystem("retention", async (tx) => {
      const rows = await tx.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE id IN (
        SELECT id FROM ${sql.identifier(table)} WHERE ${where} LIMIT ${RETENTION_BATCH}) RETURNING id`);
      return (rows as unknown as unknown[]).length;
    });
    total += deleted;
    if (deleted < RETENTION_BATCH) break;
  }
  return total;
}

/** 기한이 고정된 전용 SQL 함수를 batch 로 반복 호출 */
async function callPurgeFunction(fn: "purge_expired_audit_log" | "purge_expired_admin_sessions" | "purge_finished_admin_challenges" | "purge_finished_notification_outbox"): Promise<number> {
  let total = 0;
  for (let i = 0; i < RETENTION_MAX_BATCHES; i++) {
    const deleted = await opsSystem("retention", async (tx) => {
      const rows = await tx.execute(sql`SELECT ${sql.identifier(fn)}(${RETENTION_BATCH}) AS n`);
      return Number((rows as unknown as { n: number }[])[0]?.n ?? 0);
    });
    total += deleted;
    if (deleted < RETENTION_BATCH) break;
  }
  return total;
}

/** 구독 만료 +60일 부스를 표시하고, 다시 이용권이 생긴 부스의 표시는 지운다 */
async function markExpiredBooths(): Promise<{ marked: number; cleared: number }> {
  return opsSystem("retention", async (tx) => {
    const cleared = await tx.execute(sql`DELETE FROM booth_retention r
      WHERE r.purged_at IS NULL AND EXISTS (
        SELECT 1 FROM subscription s WHERE s.booth_id = r.booth_id
          AND s.status IN ('active', 'grace') AND COALESCE(s.grace_until, s.period_end) > now())
      RETURNING r.booth_id`);
    const marked = await tx.execute(sql`
      WITH latest AS (
        SELECT DISTINCT ON (booth_id) booth_id, COALESCE(grace_until, period_end) AS ends
        FROM subscription ORDER BY booth_id, created_at DESC, id DESC
      )
      INSERT INTO booth_retention (booth_id, expired_at, notice_due_at, purge_due_at)
      SELECT b.id, l.ends, l.ends + ${days(RETENTION.boothNoticeDays)}, l.ends + ${days(RETENTION.boothPurgeDays)}
      FROM booth b JOIN latest l ON l.booth_id = b.id
      WHERE b.status <> 'deleting'
        AND l.ends < now() - ${days(RETENTION.boothNoticeDays)}
        AND NOT (b.is_demo AND COALESCE(b.demo_expires_at > now(), false))
        AND NOT EXISTS (SELECT 1 FROM subscription s WHERE s.booth_id = b.id
          AND s.status IN ('active', 'grace') AND COALESCE(s.grace_until, s.period_end) > now())
      ON CONFLICT (booth_id) DO NOTHING
      RETURNING booth_id`);
    return { marked: (marked as unknown as unknown[]).length, cleared: (cleared as unknown as unknown[]).length };
  });
}

/** 통지가 끝나고 기한이 지난 부스의 운영 데이터를 한 부스씩 지운다 */
async function purgeDueBooths(): Promise<{ purged: number; blocked: number }> {
  const due = await opsSystem("retention", async (tx) => {
    const rows = await tx.execute(sql`SELECT booth_id FROM booth_retention
      WHERE status = 'notice_sent' AND purged_at IS NULL
        AND purge_due_at <= now() AND notice_sent_at <= now() - ${days(RETENTION.boothNoticeLeadDays)}
      ORDER BY purge_due_at LIMIT 20`);
    return (rows as unknown as { booth_id: string }[]).map((r) => r.booth_id);
  });
  let purged = 0;
  let blocked = 0;
  for (const boothId of due) {
    const outcome = await opsSystem("retention", async (tx): Promise<"purged" | "blocked" | "skipped"> => {
      const [state] = await tx.execute(sql`SELECT r.status,
          (SELECT count(*) FROM subscription s WHERE s.booth_id = r.booth_id AND s.status IN ('active', 'grace')
            AND COALESCE(s.grace_until, s.period_end) > now())::int AS live_subscriptions,
          (b.qr_image_url IS NOT NULL OR EXISTS (SELECT 1 FROM menu_item m WHERE m.booth_id = b.id AND m.image_url IS NOT NULL)) AS has_storage
        FROM booth_retention r JOIN booth b ON b.id = r.booth_id
        WHERE r.booth_id = ${boothId} FOR UPDATE OF r, b`) as unknown as { status: string; live_subscriptions: number; has_storage: boolean }[];
      if (!state || state.status !== "notice_sent" || state.live_subscriptions > 0) return "skipped";
      // Storage 객체 삭제는 아직 없다. DB 값만 지우고 완료로 표시하면 파일이 남는다 → 막고 경보 (03_구현_계획 §4 파기 순서 5)
      if (state.has_storage) {
        await tx.execute(sql`UPDATE booth_retention SET status = 'blocked_storage', updated_at = now() WHERE booth_id = ${boothId}`);
        return "blocked";
      }
      const orders = await tx.execute(sql`DELETE FROM "order" WHERE booth_id = ${boothId} RETURNING id`);
      const days_ = await tx.execute(sql`DELETE FROM business_day WHERE booth_id = ${boothId} RETURNING id`);
      await tx.execute(sql`UPDATE booth SET account_holder = NULL, bank_name = NULL, account_number_enc = NULL WHERE id = ${boothId}`);
      await tx.execute(sql`UPDATE booth_retention SET status = 'purged', purged_at = now(), updated_at = now() WHERE booth_id = ${boothId}`);
      await writeAudit(tx, {
        actor: { type: "system" }, action: "retention.booth_purged", targetType: "booth", targetId: boothId,
        after: { orders: (orders as unknown as unknown[]).length, businessDays: (days_ as unknown as unknown[]).length },
      });
      return "purged";
    });
    if (outcome === "purged") purged += 1;
    if (outcome === "blocked") blocked += 1;
  }
  return { purged, blocked };
}

export async function processRetention(): Promise<RetentionCounts> {
  const counts: RetentionCounts = {
    sessions: 0, passwordResets: 0, emailVerifications: 0, signupChallenges: 0, teamInvites: 0, adminSessions: 0, adminChallenges: 0,
    notificationOutbox: 0, webhookEvents: 0, withdrawalLedger: 0, legalBillingRecords: 0, auditLogs: 0, opsLedger: 0,
    boothsMarked: 0, boothsCleared: 0, boothsPurged: 0, boothsBlockedStorage: 0,
    webhookUnprocessedExpired: 0, boothsWaitingNotice: 0, failedGroups: 0,
  };
  const auth = days(RETENTION.authTokensDays);
  const groups: [string, () => Promise<void>][] = [
    ["sessions", async () => { counts.sessions = await deleteInBatches("session", sql`LEAST(expires_at, COALESCE(revoked_at, expires_at)) < now() - ${auth}`); }],
    ["passwordResets", async () => { counts.passwordResets = await deleteInBatches("password_reset", sql`LEAST(expires_at, COALESCE(used_at, expires_at)) < now() - ${auth}`); }],
    ["emailVerifications", async () => { counts.emailVerifications = await deleteInBatches("email_verification", sql`LEAST(expires_at, COALESCE(used_at, expires_at)) < now() - ${auth}`); }],
    // 가입 코드 대기 (0017) — 비밀번호 해시·부스 이름이 들어 있어 끝나면(사용·폐기·만료) 오래 두지 않는다
    ["signupChallenges", async () => { counts.signupChallenges = await deleteInBatches("signup_challenge", sql`LEAST(expires_at, COALESCE(used_at, expires_at), COALESCE(revoked_at, expires_at)) < now() - ${days(RETENTION.signupChallengeDays)}`); }],
    ["teamInvites", async () => { counts.teamInvites = await deleteInBatches("team_invite", sql`LEAST(expires_at, COALESCE(used_at, expires_at)) < now() - ${auth}`); }],
    ["adminSessions", async () => { counts.adminSessions = await callPurgeFunction("purge_expired_admin_sessions"); }],
    ["adminChallenges", async () => { counts.adminChallenges = await callPurgeFunction("purge_finished_admin_challenges"); }],
    ["notificationOutbox", async () => { counts.notificationOutbox = await callPurgeFunction("purge_finished_notification_outbox"); }],
    ["webhookEvents", async () => {
      counts.webhookEvents = await deleteInBatches("webhook_event", sql`processed_at IS NOT NULL AND received_at < now() - ${days(RETENTION.webhookEventDays)}`);
      counts.webhookUnprocessedExpired = await opsSystem("retention", async (tx) => {
        const rows = await tx.execute(sql`SELECT count(*)::int AS n FROM webhook_event WHERE processed_at IS NULL AND received_at < now() - ${days(RETENTION.webhookEventDays)}`);
        return (rows as unknown as { n: number }[])[0]?.n ?? 0;
      });
    }],
    ["withdrawalLedger", async () => { counts.withdrawalLedger = await deleteInBatches("withdrawal_request", sql`status IN ('completed', 'cancelled') AND COALESCE(completed_at, cancelled_at) < now() - ${days(RETENTION.withdrawalLedgerDays)}`); }],
    ["legalBillingRecords", async () => { counts.legalBillingRecords = await deleteInBatches("legal_billing_record", sql`retention_until < now()`); }],
    ["auditLogs", async () => { counts.auditLogs = await callPurgeFunction("purge_expired_audit_log"); }],
    ["opsLedger", async () => {
      const ledger = days(RETENTION.opsLedgerDays);
      counts.opsLedger = await deleteInBatches("ops_job_run", sql`started_at < now() - ${ledger}`)
        + await deleteInBatches("ops_alert", sql`created_at < now() - ${ledger}`);
    }],
    ["booths", async () => {
      const marked = await markExpiredBooths();
      counts.boothsMarked = marked.marked;
      counts.boothsCleared = marked.cleared;
      if (boothPurgeEnabled()) {
        const purged = await purgeDueBooths();
        counts.boothsPurged = purged.purged;
        counts.boothsBlockedStorage = purged.blocked;
      }
      counts.boothsWaitingNotice = await opsSystem("retention", async (tx) => {
        const rows = await tx.execute(sql`SELECT count(*)::int AS n FROM booth_retention WHERE status = 'waiting_notice' AND notice_due_at <= now()`);
        return (rows as unknown as { n: number }[])[0]?.n ?? 0;
      });
    }],
  ];
  for (const [name, run] of groups) {
    try {
      await run();
    } catch (error) {
      counts.failedGroups += 1;
      // 원문 메시지는 남기지 않는다 — 데이터군 이름과 오류 클래스만
      console.error(JSON.stringify({ job: "process-retention", group: name, error: error instanceof Error ? error.name : "unknown" }));
    }
  }
  return counts;
}
