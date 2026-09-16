/**
 * 보존·파기·경보 (운영 검증 C) — 2026-09-15
 *
 * 순수 판정(경보 모양·감시 규칙·기한 상수)은 DB 없이, 파기 경계·실행 원장·경보 원장은 실 DB 로 본다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_운영_검증_관리자_보존_복구!/05_수용_시나리오.md §3 (RET-01 ~ RET-12)
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { hasOwnerDatabase, loadEnvLocal } from "./helpers/env";
import { OPS_JOBS, CONSECUTIVE_FAILURES_HIGH } from "@/lib/ops/jobs";
import { RETENTION } from "@/lib/retention/policy";

loadEnvLocal();

describe("경보·감시 — 순수 판정", () => {
  it("RET-11 경보 모양은 허용한 필드만 — 입력에 섞인 개인정보는 나가지 않는다", async () => {
    const { alertPayload } = await import("@/lib/ops/alert");
    const dirty = {
      severity: "critical", code: "ISOLATION_VIOLATION_4", job: "integrity", count: 3, occurredAt: "2026-09-15T00:00:00Z", runId: randomUUID(),
      phone: "01012345678", email: "owner@example.com", accountNumber: "110-123-456789", token: "secret-token", payload: { raw: "webhook" },
    } as unknown as Parameters<typeof alertPayload>[0];
    const payload = alertPayload(dirty);
    expect(Object.keys(payload).sort()).toEqual(["code", "count", "job", "occurredAt", "runId", "severity", "text"]);
    const json = JSON.stringify(payload);
    for (const secret of ["01012345678", "owner@example.com", "110-123-456789", "secret-token", "webhook"]) expect(json).not.toContain(secret);
    expect(payload.text).toBe("[부스벨 긴급] integrity · ISOLATION_VIOLATION_4 · 3건 · 2026-09-15T00:00:00.000Z");
    // 코드·건수·시각이 이상하면 안전한 값으로 바꾼다
    const odd = alertPayload({ severity: "high", code: "010-1234-5678", job: "integrity", count: -5, occurredAt: "not a date" });
    expect(odd.code).toBe("INVALID_CODE");
    expect(odd.count).toBe(0);
  });

  it("실행 원장에 넣는 오류 코드·details 는 안전한 값만", async () => {
    const { safeErrorCode, safeDetails } = await import("@/lib/ops/job-run");
    const { DomainError } = await import("@/lib/db/context");
    expect(safeErrorCode(new DomainError("사용자 문구", { code: "LAST_OWNER" }))).toBe("LAST_OWNER");
    const driver = Object.assign(new Error("duplicate key value (phone_enc)=(abc@example.com 01012345678)"), { name: "PostgresError" });
    expect(safeErrorCode(driver)).toBe("PostgresError");
    expect(safeErrorCode("문자열")).toBe("UNKNOWN");
    expect(safeDetails({ sent: 3, disabled: true, phone: "01012345678", nested: { a: 1 }, "bad key": 1, nan: Number.NaN })).toEqual({ sent: 3, disabled: true });
  });

  it("RET-10 감시는 무실행·연속 실패·멈춤·적체를 경보하고, 막 배포한 뒤에는 조용하다", async () => {
    const { evaluateHealth } = await import("@/lib/ops/monitor");
    const now = new Date("2026-09-15T12:00:00Z");
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
    const healthy = (Object.keys(OPS_JOBS) as (keyof typeof OPS_JOBS)[]).map((job) => ({ job, lastSuccessAt: minutesAgo(1), recentStatuses: ["succeeded" as const], oldestRunningStartedAt: null }));
    const base = { now, monitoringSince: minutesAgo(10_000), jobs: healthy, failedWithdrawals: 0, staleNotifications: 0, unprocessedWebhooks: 0, retentionWaitingNotice: 0, retentionBlockedStorage: 0 };
    expect(evaluateHealth(base)).toEqual([]);

    const withJob = (job: keyof typeof OPS_JOBS, patch: object) => ({ ...base, jobs: base.jobs.map((j) => (j.job === job ? { ...j, ...patch } : j)) });
    const codes = (s: Parameters<typeof evaluateHealth>[0]) => evaluateHealth(s).map((a) => `${a.severity}:${a.job}:${a.code}`);

    expect(codes(withJob("purge-phones", { lastSuccessAt: minutesAgo(27 * 60) }))).toEqual(["high:purge-phones:JOB_STALE"]);
    expect(codes(withJob("purge-phones", { lastSuccessAt: minutesAgo(51 * 60) }))).toEqual(["critical:purge-phones:JOB_STALE"]);
    expect(codes(withJob("integrity", { recentStatuses: Array(CONSECUTIVE_FAILURES_HIGH).fill("failed") }))).toEqual(["high:integrity:JOB_CONSECUTIVE_FAILURES"]);
    expect(codes(withJob("integrity", { recentStatuses: ["failed", "succeeded", "failed"] }))).toEqual([]);
    expect(codes(withJob("process-retention", { oldestRunningStartedAt: minutesAgo(45) }))).toEqual(["high:process-retention:JOB_STUCK"]);
    // 한 번도 성공 못 한 잡: 감시가 오래 돌았으면 경보, 막 배포했으면(감시 기록 없음·짧음) 조용
    expect(codes({ ...withJob("process-retention", { lastSuccessAt: null }), monitoringSince: minutesAgo(30 * 60) })).toEqual(["high:process-retention:JOB_NEVER_SUCCEEDED"]);
    expect(codes({ ...withJob("process-retention", { lastSuccessAt: null }), monitoringSince: minutesAgo(20) })).toEqual([]);
    expect(codes({ ...withJob("process-retention", { lastSuccessAt: null }), monitoringSince: null })).toEqual([]);
    // monitor-jobs 자신은 외부 heartbeat 가 본다
    expect(codes(withJob("monitor-jobs", { lastSuccessAt: minutesAgo(10_000) }))).toEqual([]);

    expect(codes({ ...base, failedWithdrawals: 2, staleNotifications: 1, unprocessedWebhooks: 4, retentionBlockedStorage: 1, retentionWaitingNotice: 3 })).toEqual([
      "high:process-withdrawals:WITHDRAWAL_FAILED",
      "high:process-notifications:NOTIFICATION_BACKLOG",
      "high:process-retention:WEBHOOK_UNPROCESSED",
      "high:process-retention:RETENTION_BLOCKED_STORAGE",
      "normal:process-retention:RETENTION_NOTICE_PENDING",
    ]);
  });

  it("RET-12 격리 위반은 critical, 그 밖의 정합성 위반은 high 로 번호 코드만 싣는다", async () => {
    const { integrityAlerts } = await import("@/lib/ops/integrity-alerts");
    const alerts = integrityAlerts([
      { check: 4, name: "기기와 주문의 부스 불일치", count: 2, isolation: true },
      { check: 6, name: "파기 기한이 지난 전화번호", count: 5, isolation: false },
    ], randomUUID(), "2026-09-15T00:00:00Z");
    expect(alerts.map((a) => [a.severity, a.code, a.count])).toEqual([["critical", "ISOLATION_VIOLATION_4", 2], ["high", "INTEGRITY_VIOLATION_6", 5]]);
    expect(JSON.stringify(alerts)).not.toContain("부스 불일치");
  });

  it("기한 상수는 SQL 함수에 고정된 기한과 같다 · cron 주기는 vercel.json 과 같다", () => {
    const sqlText = readFileSync("drizzle/0014_ops_retention.sql", "utf8");
    expect(sqlText).toContain(`interval '${RETENTION.auditLogDays === 365 ? "1 year" : `${RETENTION.auditLogDays} days`}'`);
    expect(sqlText).toContain(`now() - interval '${RETENTION.adminSessionsDays} days'`);
    expect(sqlText).toContain(`now() - interval '${RETENTION.notificationOutboxDays} days'`);
    // 관리자 이메일 코드 대기 상태 (2026-09-16 · 0015)
    const challengeSql = readFileSync("drizzle/0015_admin_email_otp.sql", "utf8");
    expect(challengeSql).toContain(`now() - interval '${RETENTION.adminChallengeDays} days'`);
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] };
    for (const spec of Object.values(OPS_JOBS)) {
      expect(vercel.crons, spec.path).toContainEqual({ path: spec.path, schedule: spec.schedule });
    }
  });

  it("운영 system 예외는 네 개뿐이다", () => {
    const src = readFileSync("lib/ops/system.ts", "utf8");
    const list = src.match(/OPS_SYSTEM_EXCEPTIONS = \[([^\]]*)\]/)?.[1] ?? "";
    expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual(["alert", "jobRun", "monitor", "retention"]);
  });
});

describe("cron 인증 — 새 잡도 fail-closed", () => {
  const saved = { cron: process.env.CRON_SECRET, beat: process.env.OPS_HEARTBEAT_SECRET };
  afterEach(() => {
    process.env.CRON_SECRET = saved.cron;
    process.env.OPS_HEARTBEAT_SECRET = saved.beat;
  });
  it("비밀이 없으면 503, 틀리면 401 — DB 에 닿기 전에 막는다", async () => {
    const routes = [await import("@/app/api/cron/process-retention/route"), await import("@/app/api/cron/monitor-jobs/route")];
    delete process.env.CRON_SECRET;
    for (const route of routes) expect((await route.GET(new Request("http://x/"))).status).toBe(503);
    process.env.CRON_SECRET = "cron-secret-for-test-000";
    for (const route of routes) expect((await route.GET(new Request("http://x/", { headers: { authorization: "Bearer wrong-secret-000000" } }))).status).toBe(401);
    const beat = await import("@/app/api/health/jobs/route");
    delete process.env.OPS_HEARTBEAT_SECRET;
    expect((await beat.GET(new Request("http://x/"))).status).toBe(503);
    process.env.OPS_HEARTBEAT_SECRET = "heartbeat-secret-000000";
    // cron 비밀로는 heartbeat 를 부를 수 없고, 반대도 마찬가지다
    expect((await beat.GET(new Request("http://x/", { headers: { authorization: "Bearer cron-secret-for-test-000" } }))).status).toBe(401);
    expect((await routes[0]!.GET(new Request("http://x/", { headers: { authorization: "Bearer heartbeat-secret-000000" } }))).status).toBe(401);
  });
});

describe.skipIf(!hasOwnerDatabase())("보존·파기·경보 — 실 DB", { timeout: 90_000 }, () => {
  const run = randomUUID().slice(0, 8);
  const boothA = randomUUID();
  const boothB = randomUUID();
  const ownerA = randomUUID();
  let owner: postgres.Sql;
  let startedAt: string;
  const env = { url: process.env.OPS_ALERT_WEBHOOK_URL, flag: process.env.RETENTION_BOOTH_PURGE_ENABLED };

  beforeAll(async () => {
    owner = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
    const [clock] = await owner<{ now: string }[]>`SELECT now()::text AS now`;
    startedAt = clock!.now;
    await owner`INSERT INTO booth (id, name, slug, status) VALUES
      (${boothA}, '보존 A', ${`retention-a-${run}`}, 'active'), (${boothB}, '보존 B', ${`retention-b-${run}`}, 'active')`;
    await owner`INSERT INTO account (id, booth_id, email, password_hash, role, name, email_verified)
      VALUES (${ownerA}, ${boothA}, ${`retention-owner-${run}@example.invalid`}, 'h', 'owner', '주인', true)`;
  });

  afterAll(async () => {
    process.env.OPS_ALERT_WEBHOOK_URL = env.url;
    process.env.RETENTION_BOOTH_PURGE_ENABLED = env.flag;
    if (!owner) return;
    await owner`DELETE FROM booth WHERE id IN (${boothA}, ${boothB})`;
    await owner`DELETE FROM ops_alert WHERE created_at >= ${startedAt}::timestamptz`;
    await owner`DELETE FROM ops_job_run WHERE started_at >= ${startedAt}::timestamptz OR job = 'process-retention' AND error_code = 'TEST_FAILURE'`;
    await owner.end({ timeout: 5 });
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("RET-09 실행 원장은 성공 건수·details 와 실패 코드를 남기고, 원문 오류는 남기지 않는다", async () => {
    const { runJob } = await import("@/lib/ops/job-run");
    const ok = await runJob("purge-phones", async () => ({ processed: 7, details: { purged: 7, phone: "01012345678" as unknown as number } }));
    expect(ok.ok).toBe(true);
    const failed = await runJob("purge-phones", async () => { throw Object.assign(new Error("value 01099998888 violates"), { name: "PostgresError" }); });
    expect(failed).toMatchObject({ ok: false, errorCode: "PostgresError" });
    const partial = await runJob("purge-phones", async () => ({ processed: 3, errorCode: "RETENTION_GROUP_FAILED" }));
    expect(partial).toMatchObject({ ok: false, errorCode: "RETENTION_GROUP_FAILED" });
    const [okId, failedId, partialId] = [ok.runId!, failed.runId!, partial.runId!];
    expect([okId, failedId, partialId].every(Boolean)).toBe(true);
    const rows = await owner<{ id: string; status: string; processed: number; error_code: string | null; details: unknown; finished_at: Date | null }[]>`
      SELECT id, status, processed, error_code, details, finished_at FROM ops_job_run WHERE id IN (${okId}, ${failedId}, ${partialId})`;
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[okId]).toMatchObject({ status: "succeeded", processed: 7, error_code: null, details: { purged: 7 } });
    expect(byId[failedId]).toMatchObject({ status: "failed", processed: 0, error_code: "PostgresError" });
    expect(byId[partialId]).toMatchObject({ status: "failed", processed: 3, error_code: "RETENTION_GROUP_FAILED" });
    expect(JSON.stringify(rows)).not.toMatch(/0101234|0109999/);
    expect(rows.every((r) => r.finished_at !== null)).toBe(true);
  });

  it("RET-11 경보 원장: 억제 시간 안의 같은 경보는 기록만, 채널 없음·전달 실패 코드가 남는다", async () => {
    const { raiseAlerts, deliverAlert } = await import("@/lib/ops/alert");
    const code = `TEST_ALERT_${run.replace(/[^a-z0-9]/gi, "").toUpperCase()}`;
    const alert = { severity: "high" as const, code, job: "process-retention" as const, count: 2, occurredAt: new Date().toISOString() };
    const seen: string[] = [];
    const first = await raiseAlerts([alert], async (payload) => { seen.push(JSON.stringify(payload)); return { ok: true }; });
    const second = await raiseAlerts([alert], async (payload) => { seen.push(JSON.stringify(payload)); return { ok: true }; });
    expect(first).toEqual({ raised: 1, delivered: 1, suppressed: 0, failed: 0 });
    expect(second).toEqual({ raised: 1, delivered: 0, suppressed: 1, failed: 0 });
    expect(seen).toHaveLength(1);
    const rows = await owner<{ suppressed: boolean; delivered_at: Date | null }[]>`SELECT suppressed, delivered_at FROM ops_alert WHERE code = ${code} ORDER BY created_at`;
    expect(rows.map((r) => [r.suppressed, r.delivered_at !== null])).toEqual([[false, true], [true, false]]);

    // 채널 없음
    delete process.env.OPS_ALERT_WEBHOOK_URL;
    const other = { ...alert, code: `${code}_NOCH` };
    expect(await raiseAlerts([other])).toMatchObject({ failed: 1 });
    const [noChannel] = await owner<{ delivery_error: string }[]>`SELECT delivery_error FROM ops_alert WHERE code = ${other.code}`;
    expect(noChannel?.delivery_error).toBe("NO_CHANNEL");

    // 웹훅: 실제 네트워크 대신 fetch 를 가짜로 — https 만 허용, HTTP 오류 코드를 남긴다
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("", { status: 500 })).mockResolvedValueOnce(new Response("", { status: 200 }));
    try {
      process.env.OPS_ALERT_WEBHOOK_URL = "https://hooks.example.invalid/ops";
      expect(await deliverAlert({ ...alertPayloadFor(other) })).toEqual({ ok: false, code: "WEBHOOK_HTTP_500" });
      expect(await deliverAlert({ ...alertPayloadFor(other) })).toEqual({ ok: true });
      const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)) as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual(["code", "count", "job", "occurredAt", "runId", "severity", "text"]);
      process.env.OPS_ALERT_WEBHOOK_URL = "http://insecure.example.invalid/ops";
      expect(await deliverAlert({ ...alertPayloadFor(other) })).toEqual({ ok: false, code: "CHANNEL_NOT_HTTPS" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      fetchMock.mockRestore();
      delete process.env.OPS_ALERT_WEBHOOK_URL;
    }
    // 전달기가 예외를 던져도 원장은 남는다
    const thrown = { ...alert, code: `${code}_THROW` };
    expect(await raiseAlerts([thrown], async () => { throw new Error("boom 01012345678"); })).toMatchObject({ failed: 1 });
    const [exception] = await owner<{ delivery_error: string }[]>`SELECT delivery_error FROM ops_alert WHERE code = ${thrown.code}`;
    expect(exception?.delivery_error).toBe("DELIVERY_EXCEPTION");
  });

  it("RET-02 · RET-06 · RET-07 · RET-08 · RET-05 기한 경계 — 지난 것만 지우고 직전 것·미처리 웹훅·진행 중 outbox 는 남긴다", async () => {
    const ago = (d: number) => `${d} days`;
    const id = () => randomUUID();
    const ids = {
      sessionOld: id(), sessionNew: id(), sessionRevokedOld: id(), resetOld: id(), resetNew: id(), verifyOld: id(), signupOld: id(), signupRevokedOld: id(), signupNew: id(), signupLive: id(), inviteOld: id(), inviteNew: id(),
      orderSent: id(), orderPending: id(), outboxSent: id(), outboxPending: id(),
      hookDone: id(), hookDoneNew: id(), hookOpen: id(), wdOld: id(), wdNew: id(), wdPending: id(), legalOld: id(), legalNew: id(),
      auditOld: id(), auditNew: id(), adminId: id(), adminOld: id(), adminNew: id(), opsOld: id(),
    };
    const t = (days: string) => owner`SELECT now() - ${days}::interval AS at`.then((r) => r[0]!.at as Date);
    await owner`INSERT INTO session (id, booth_id, account_id, token_hash, expires_at, created_at) VALUES
      (${ids.sessionOld}, ${boothA}, ${ownerA}, ${`ret-s1-${run}`}, ${await t(ago(RETENTION.authTokensDays + 1))}, ${await t(ago(60))}),
      (${ids.sessionNew}, ${boothA}, ${ownerA}, ${`ret-s2-${run}`}, ${await t(ago(RETENTION.authTokensDays - 1))}, ${await t(ago(60))})`;
    await owner`INSERT INTO session (id, booth_id, account_id, token_hash, expires_at, revoked_at) VALUES
      (${ids.sessionRevokedOld}, ${boothA}, ${ownerA}, ${`ret-s3-${run}`}, now() + interval '10 days', ${await t(ago(RETENTION.authTokensDays + 1))})`;
    await owner`INSERT INTO password_reset (id, booth_id, account_id, token_hash, expires_at, used_at) VALUES
      (${ids.resetOld}, ${boothA}, ${ownerA}, ${`ret-r1-${run}`}, now(), ${await t(ago(RETENTION.authTokensDays + 1))}),
      (${ids.resetNew}, ${boothA}, ${ownerA}, ${`ret-r2-${run}`}, ${await t(ago(RETENTION.authTokensDays - 1))}, NULL)`;
    await owner`INSERT INTO email_verification (id, booth_id, account_id, token_hash, expires_at) VALUES
      (${ids.verifyOld}, ${boothA}, ${ownerA}, ${`ret-v1-${run}`}, ${await t(ago(RETENTION.authTokensDays + 1))})`;
    // 가입 코드 대기 (0017) — 끝난 지 1일 넘은 것만 지운다. 아직 살아 있는 대기 건은 남는다
    await owner`INSERT INTO signup_challenge (id, email, password_hash, booth_name, challenge_hash, code_hash, expires_at, used_at, revoked_at) VALUES
      (${ids.signupOld}, ${`ret-su1-${run}@example.invalid`}, 'h', 'b', ${`ret-su1-${run}`}, 'c', ${await t(ago(RETENTION.signupChallengeDays + 1))}, NULL, NULL),
      (${ids.signupRevokedOld}, ${`ret-su2-${run}@example.invalid`}, 'h', 'b', ${`ret-su2-${run}`}, 'c', now() + interval '10 minutes', NULL, ${await t(ago(RETENTION.signupChallengeDays + 1))}),
      (${ids.signupNew}, ${`ret-su3-${run}@example.invalid`}, 'h', 'b', ${`ret-su3-${run}`}, 'c', now() - interval '1 hour', now() - interval '1 hour', NULL),
      (${ids.signupLive}, ${`ret-su4-${run}@example.invalid`}, 'h', 'b', ${`ret-su4-${run}`}, 'c', now() + interval '10 minutes', NULL, NULL)`;
    await owner`INSERT INTO team_invite (id, booth_id, email, token_hash, expires_at) VALUES
      (${ids.inviteOld}, ${boothA}, ${`ret-i1-${run}@example.invalid`}, ${`ret-i1-${run}`}, ${await t(ago(RETENTION.authTokensDays + 1))}),
      (${ids.inviteNew}, ${boothA}, ${`ret-i2-${run}@example.invalid`}, ${`ret-i2-${run}`}, ${await t(ago(RETENTION.authTokensDays - 1))})`;
    await owner`INSERT INTO business_day (booth_id, service_date) VALUES (${boothA}, '2025-01-01')`;
    await owner`INSERT INTO "order" (id, booth_id, service_date, queue_number, total_amount, idempotency_key, status) VALUES
      (${ids.orderSent}, ${boothA}, '2025-01-01', 1, 1000, ${ids.orderSent}, 'COMPLETED'),
      (${ids.orderPending}, ${boothA}, '2025-01-01', 2, 1000, ${ids.orderPending}, 'COMPLETED')`;
    await owner`INSERT INTO notification_outbox (id, booth_id, order_id, status, sent_at, created_at) VALUES
      (${ids.outboxSent}, ${boothA}, ${ids.orderSent}, 'sent', ${await t(ago(RETENTION.notificationOutboxDays + 1))}, ${await t(ago(200))}),
      (${ids.outboxPending}, ${boothA}, ${ids.orderPending}, 'pending', NULL, ${await t(ago(200))})`;
    await owner`INSERT INTO webhook_event (id, event_id, event_type, payload, signature_ok, processed_at, received_at) VALUES
      (${ids.hookDone}, ${`ret-h1-${run}`}, 'test', '{}'::jsonb, true, now(), ${await t(ago(RETENTION.webhookEventDays + 1))}),
      (${ids.hookDoneNew}, ${`ret-h2-${run}`}, 'test', '{}'::jsonb, true, now(), ${await t(ago(RETENTION.webhookEventDays - 1))}),
      (${ids.hookOpen}, ${`ret-h3-${run}`}, 'test', '{}'::jsonb, true, NULL, ${await t(ago(RETENTION.webhookEventDays + 1))})`;
    await owner`INSERT INTO withdrawal_request (id, scope, mode, status, account_id, booth_id, purge_at, idempotency_key, completed_at) VALUES
      (${ids.wdOld}, 'account', 'grace', 'completed', ${id()}, ${boothA}, now(), ${ids.wdOld}, ${await t(ago(RETENTION.withdrawalLedgerDays + 1))}),
      (${ids.wdNew}, 'account', 'grace', 'completed', ${id()}, ${boothA}, now(), ${ids.wdNew}, ${await t(ago(RETENTION.withdrawalLedgerDays - 1))})`;
    await owner`INSERT INTO withdrawal_request (id, scope, mode, status, account_id, booth_id, purge_at, idempotency_key, requested_at) VALUES
      (${ids.wdPending}, 'account', 'grace', 'failed', ${id()}, ${boothB}, now() + interval '1 day', ${ids.wdPending}, ${await t(ago(900))})`;
    await owner`INSERT INTO legal_billing_record (id, withdrawal_request_id, provider, provider_ref, plan, status, period_start, period_end, retention_until) VALUES
      (${ids.legalOld}, ${id()}, 'groble', ${`ret-l1-${run}`}, 'p', 'active', now(), now(), now() - interval '1 second'),
      (${ids.legalNew}, ${id()}, 'groble', ${`ret-l2-${run}`}, 'p', 'active', now(), now(), now() + interval '1 day')`;
    await owner`INSERT INTO audit_log (id, booth_id, actor_type, action, target_type, created_at) VALUES
      (${ids.auditOld}, ${boothB}, 'system', 'retention.test', 'booth', ${await t("1 year 1 day")}),
      (${ids.auditNew}, ${boothB}, 'system', 'retention.test', 'booth', ${await t("1 year -1 day")})`;
    await owner`INSERT INTO super_admin (id, email, password_hash, totp_secret_enc) VALUES (${ids.adminId}, ${`ret-admin-${run}@example.invalid`}, 'h', 's')`;
    await owner`INSERT INTO admin_session (id, admin_id, token_hash, expires_at) VALUES
      (${ids.adminOld}, ${ids.adminId}, ${`ret-a1-${run}`}, ${await t(ago(RETENTION.adminSessionsDays + 1))}),
      (${ids.adminNew}, ${ids.adminId}, ${`ret-a2-${run}`}, ${await t(ago(RETENTION.adminSessionsDays - 1))})`;
    await owner`INSERT INTO ops_job_run (id, job, status, started_at) VALUES (${ids.opsOld}, 'integrity', 'succeeded', ${await t(ago(RETENTION.opsLedgerDays + 1))})`;

    const { processRetention } = await import("@/lib/retention/process");
    const counts = await processRetention();
    expect(counts.failedGroups).toBe(0);
    expect(counts.webhookUnprocessedExpired).toBeGreaterThanOrEqual(1);

    const exists = async (table: string, rowId: string) => (await owner.unsafe(`SELECT 1 FROM "${table}" WHERE id = $1`, [rowId])).length === 1;
    const expectGone = async (table: string, ...rowIds: string[]) => { for (const r of rowIds) expect(await exists(table, r), `${table} ${r} 는 지워져야 합니다`).toBe(false); };
    const expectKept = async (table: string, ...rowIds: string[]) => { for (const r of rowIds) expect(await exists(table, r), `${table} ${r} 는 남아야 합니다`).toBe(true); };
    await expectGone("session", ids.sessionOld, ids.sessionRevokedOld);
    await expectKept("session", ids.sessionNew);
    await expectGone("password_reset", ids.resetOld);
    await expectKept("password_reset", ids.resetNew);
    await expectGone("email_verification", ids.verifyOld);
    await expectGone("signup_challenge", ids.signupOld, ids.signupRevokedOld);
    await expectKept("signup_challenge", ids.signupNew, ids.signupLive);
    await expectGone("team_invite", ids.inviteOld);
    await expectKept("team_invite", ids.inviteNew);
    await expectGone("notification_outbox", ids.outboxSent);
    await expectKept("notification_outbox", ids.outboxPending);
    await expectGone("webhook_event", ids.hookDone);
    await expectKept("webhook_event", ids.hookDoneNew, ids.hookOpen);
    await expectGone("withdrawal_request", ids.wdOld);
    await expectKept("withdrawal_request", ids.wdNew, ids.wdPending);
    await expectGone("legal_billing_record", ids.legalOld);
    await expectKept("legal_billing_record", ids.legalNew);
    await expectGone("audit_log", ids.auditOld);
    await expectKept("audit_log", ids.auditNew);
    await expectGone("admin_session", ids.adminOld);
    await expectKept("admin_session", ids.adminNew);
    await expectGone("ops_job_run", ids.opsOld);

    await owner`DELETE FROM webhook_event WHERE id IN (${ids.hookDoneNew}, ${ids.hookOpen})`;
    await owner`DELETE FROM withdrawal_request WHERE id IN (${ids.wdNew}, ${ids.wdPending})`;
    await owner`DELETE FROM legal_billing_record WHERE id = ${ids.legalNew}`;
    await owner`DELETE FROM super_admin WHERE id = ${ids.adminId}`;
  });

  it("RET-01 · RET-02 전화번호: 마감 +7일·미마감 주문 +7일은 지우고, 기한 직전은 남긴다", async () => {
    const booth = randomUUID();
    await owner`INSERT INTO booth (id, name, slug, status) VALUES (${booth}, '번호 파기', ${`phones-${run}`}, 'active')`;
    await owner`INSERT INTO business_day (booth_id, service_date, closed_at, phone_purge_at) VALUES
      (${booth}, '2026-07-01', now() - interval '8 days', now() - interval '1 day'),
      (${booth}, '2026-07-02', now() - interval '6 days', now() + interval '1 day')`;
    await owner`INSERT INTO business_day (booth_id, service_date) VALUES (${booth}, '2026-07-03')`;
    const ids = { closedPast: randomUUID(), closedFuture: randomUUID(), openOld: randomUUID(), openNew: randomUUID() };
    await owner`INSERT INTO "order" (id, booth_id, service_date, queue_number, total_amount, idempotency_key, phone_enc, notify_consent, created_at) VALUES
      (${ids.closedPast}, ${booth}, '2026-07-01', 1, 1000, ${ids.closedPast}, 'enc-a', true, now() - interval '9 days'),
      (${ids.closedFuture}, ${booth}, '2026-07-02', 1, 1000, ${ids.closedFuture}, 'enc-b', true, now() - interval '7 days'),
      (${ids.openOld}, ${booth}, '2026-07-03', 1, 1000, ${ids.openOld}, 'enc-c', true, now() - interval '7 days 1 hour'),
      (${ids.openNew}, ${booth}, '2026-07-03', 2, 1000, ${ids.openNew}, 'enc-d', true, now() - interval '6 days 23 hours')`;
    try {
      const { withSystem } = await import("@/lib/db/tx");
      const { system } = await import("@/lib/db/repo");
      await withSystem((tx) => system.purgeExpiredPhones(tx));
      const rows = await owner<{ id: string; phone_enc: string | null; notify_consent: boolean }[]>`SELECT id, phone_enc, notify_consent FROM "order" WHERE booth_id = ${booth}`;
      const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
      expect(byId[ids.closedPast]).toMatchObject({ phone_enc: null, notify_consent: false });
      expect(byId[ids.openOld]).toMatchObject({ phone_enc: null, notify_consent: false });
      expect(byId[ids.closedFuture]?.phone_enc).toBe("enc-b");
      expect(byId[ids.openNew]?.phone_enc).toBe("enc-d");
    } finally {
      await owner`DELETE FROM booth WHERE id = ${booth}`;
    }
  });

  it("RET-07 감사·세션·outbox 파기 함수는 system 문맥·batch 상한 밖에서 거부된다", async () => {
    const { withBooth, withSystem } = await import("@/lib/db/tx");
    const ctx = { type: "account", boothId: boothA, accountId: ownerA, role: "owner" } as const;
    for (const fn of ["purge_expired_audit_log", "purge_expired_admin_sessions", "purge_finished_notification_outbox"]) {
      const asAccount = await withBooth(ctx, (tx) => tx.execute(sql`SELECT ${sql.identifier(fn)}(10)`)).then(() => null, (e: { cause?: { message?: string } }) => e.cause?.message ?? "");
      expect(asAccount, fn).toMatch(/system retention context required/);
      for (const limit of [0, 5001]) {
        const bad = await withSystem((tx) => tx.execute(sql`SELECT ${sql.identifier(fn)}(${limit})`)).then(() => null, (e: { cause?: { message?: string } }) => e.cause?.message ?? "");
        expect(bad, `${fn}(${limit})`).toMatch(/batch must be 1 to 5000/);
      }
    }
    // 감사 로그 일반 DELETE 는 system 이어도 막힌다 (정책 없음 + 불변 트리거)
    const deleted = await withSystem((tx) => tx.execute(sql`DELETE FROM audit_log WHERE booth_id = ${boothB} RETURNING id`)).then((r) => (r as unknown as unknown[]).length, () => -1);
    expect(deleted === 0 || deleted === -1).toBe(true);
  });

  it("RET-03 · RET-04 부스 운영 데이터: 만료 +60일 표시 → 통지 뒤 +90일에 그 부스만 파기 · 플래그·Storage 로 막힘", async () => {
    const booths = { expired: randomUUID(), renewed: randomUUID(), recent: randomUUID(), withImage: randomUUID(), other: randomUUID() };
    await owner`INSERT INTO booth (id, name, slug, status, account_holder, bank_name, account_number_enc) VALUES
      (${booths.expired}, '만료', ${`ret-exp-${run}`}, 'closed', '예금주', '은행', 'enc-account'),
      (${booths.renewed}, '갱신', ${`ret-ren-${run}`}, 'active', NULL, NULL, NULL),
      (${booths.recent}, '최근 만료', ${`ret-rec-${run}`}, 'closed', NULL, NULL, NULL),
      (${booths.withImage}, '사진', ${`ret-img-${run}`}, 'closed', NULL, NULL, NULL),
      (${booths.other}, '다른 부스', ${`ret-oth-${run}`}, 'active', '예금주', '은행', 'enc-other')`;
    const sub = (booth: string, status: string, ends: string) => owner`INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider)
      VALUES (${booth}, 'test', ${status}::subscription_status, now() - interval '400 days', now() - ${ends}::interval, 'manual')`;
    await sub(booths.expired, "expired", "100 days");
    await sub(booths.renewed, "expired", "100 days");
    await owner`INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider) VALUES (${booths.renewed}, 'test', 'active', now(), now() + interval '10 days', 'manual')`;
    await sub(booths.recent, "expired", "30 days");
    await sub(booths.withImage, "expired", "100 days");
    await owner`UPDATE booth SET qr_image_url = 'https://storage.example.invalid/qr.png' WHERE id = ${booths.withImage}`;
    for (const booth of [booths.expired, booths.other]) {
      await owner`INSERT INTO business_day (booth_id, service_date) VALUES (${booth}, '2025-05-05')`;
      await owner`INSERT INTO "order" (booth_id, service_date, queue_number, total_amount, idempotency_key) VALUES (${booth}, '2025-05-05', 1, 5000, ${randomUUID()})`;
    }
    const { processRetention } = await import("@/lib/retention/process");
    try {
      delete process.env.RETENTION_BOOTH_PURGE_ENABLED;
      await processRetention();
      const marked = await owner<{ booth_id: string; status: string }[]>`SELECT booth_id, status FROM booth_retention WHERE booth_id IN ${owner(Object.values(booths))}`;
      expect(Object.fromEntries(marked.map((m) => [m.booth_id, m.status]))).toEqual({ [booths.expired]: "waiting_notice", [booths.withImage]: "waiting_notice" });

      // 통지 전에는 플래그를 켜도 지우지 않는다
      process.env.RETENTION_BOOTH_PURGE_ENABLED = "true";
      expect((await processRetention()).boothsPurged).toBe(0);
      // 통지를 보냈다고 표시(40일 전) — 플래그가 꺼져 있으면 지우지 않는다
      await owner`UPDATE booth_retention SET status = 'notice_sent', notice_sent_at = now() - interval '40 days' WHERE booth_id IN (${booths.expired}, ${booths.withImage})`;
      delete process.env.RETENTION_BOOTH_PURGE_ENABLED;
      expect((await processRetention()).boothsPurged).toBe(0);
      process.env.RETENTION_BOOTH_PURGE_ENABLED = "true";
      const counts = await processRetention();
      expect(counts.boothsPurged).toBe(1);
      expect(counts.boothsBlockedStorage).toBe(1);

      const [expiredBooth] = await owner`SELECT account_holder, bank_name, account_number_enc, status FROM booth WHERE id = ${booths.expired}`;
      expect(expiredBooth).toEqual({ account_holder: null, bank_name: null, account_number_enc: null, status: "closed" });
      const [left] = await owner<{ orders: number; days: number }[]>`SELECT (SELECT count(*) FROM "order" WHERE booth_id = ${booths.expired})::int AS orders, (SELECT count(*) FROM business_day WHERE booth_id = ${booths.expired})::int AS days`;
      expect(left).toEqual({ orders: 0, days: 0 });
      // 다른 부스는 그대로
      const [other] = await owner<{ orders: number; acc: string }[]>`SELECT (SELECT count(*) FROM "order" WHERE booth_id = ${booths.other})::int AS orders, (SELECT account_number_enc FROM booth WHERE id = ${booths.other}) AS acc`;
      expect(other).toEqual({ orders: 1, acc: "enc-other" });
      const states = await owner<{ booth_id: string; status: string }[]>`SELECT booth_id, status FROM booth_retention WHERE booth_id IN (${booths.expired}, ${booths.withImage})`;
      expect(Object.fromEntries(states.map((s) => [s.booth_id, s.status]))).toEqual({ [booths.expired]: "purged", [booths.withImage]: "blocked_storage" });
      const audits = await owner`SELECT actor_type, after FROM audit_log WHERE action = 'retention.booth_purged' AND target_id = ${booths.expired}`;
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({ actor_type: "system", after: { orders: 1, businessDays: 1 } });
      // 다시 돌려도 이미 파기한 부스를 또 지우지 않는다
      expect((await processRetention()).boothsPurged).toBe(0);
    } finally {
      delete process.env.RETENTION_BOOTH_PURGE_ENABLED;
      await owner`DELETE FROM booth WHERE id IN ${owner(Object.values(booths))}`;
    }
  });

  it("RET-10 감시 수집: 연속 실패와 heartbeat — 감시가 성공한 뒤에만 200", async () => {
    const { collectHealth, evaluateHealth, heartbeat } = await import("@/lib/ops/monitor");
    for (let i = 0; i < CONSECUTIVE_FAILURES_HIGH; i++) {
      await owner`INSERT INTO ops_job_run (job, status, started_at, finished_at, error_code) VALUES ('process-retention', 'failed', now() - ${`${i + 1} minutes`}::interval, now(), 'TEST_FAILURE')`;
    }
    const alerts = evaluateHealth(await collectHealth());
    expect(alerts.map((a) => `${a.job}:${a.code}`)).toContain("process-retention:JOB_CONSECUTIVE_FAILURES");
    await owner`DELETE FROM ops_job_run WHERE job = 'monitor-jobs'`;
    expect((await heartbeat()).ok).toBe(false);
    await owner`INSERT INTO ops_job_run (job, status, started_at, finished_at) VALUES ('monitor-jobs', 'succeeded', now() - interval '2 minutes', now() - interval '1 minute')`;
    const beat = await heartbeat();
    expect(beat).toMatchObject({ ok: true, criticalAlerts: 0 });
    expect(beat.monitorAgeMinutes).toBeLessThanOrEqual(2);
  });

  it("운영 원장은 부스·키오스크·가짜 관리자에게 보이지 않는다", async () => {
    const { withBooth } = await import("@/lib/db/tx");
    const ctx = { type: "account", boothId: boothA, accountId: ownerA, role: "owner" } as const;
    const seen = await withBooth(ctx, (tx) => tx.execute(sql`SELECT
      (SELECT count(*) FROM ops_job_run)::int AS runs, (SELECT count(*) FROM ops_alert)::int AS alerts, (SELECT count(*) FROM booth_retention)::int AS retention`));
    expect((seen as unknown as Record<string, number>[])[0]).toEqual({ runs: 0, alerts: 0, retention: 0 });
    const writeAttempt = await withBooth(ctx, (tx) => tx.execute(sql`INSERT INTO ops_alert (severity, code, job, dedupe_key) VALUES ('critical', 'FAKE', 'integrity', 'x')`)).then(() => "inserted", () => "rejected");
    expect(writeAttempt).toBe("rejected");
  });
});

function alertPayloadFor(alert: { severity: "high"; code: string; job: "process-retention"; count: number; occurredAt: string }) {
  return {
    severity: alert.severity, code: alert.code, job: alert.job, count: alert.count, occurredAt: alert.occurredAt, runId: null,
    text: `[부스벨 높음] ${alert.job} · ${alert.code} · ${alert.count}건 · ${alert.occurredAt}`,
  };
}
