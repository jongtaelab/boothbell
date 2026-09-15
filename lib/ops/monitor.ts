import "server-only";

/**
 * 잡 감시 — 10분마다 (/api/cron/monitor-jobs).
 *
 * 로그만으로는 "cron 자체가 안 돈다" 를 알 수 없다. 실행 원장(ops_job_run)을 읽어
 *   · 마지막 성공이 기대 주기보다 오래됨 (stale)
 *   · 연속 실패 · running 으로 멈춤
 *   · 적체 (실패한 탈퇴 · 오래 걸린 문자 outbox · 미처리 웹훅 · 통지 대기/Storage 로 막힌 보존 파기)
 * 를 경보로 만든다. 판정(evaluate)은 순수 함수라 단위 테스트한다.
 * 감시 자체가 멈추는 경우는 외부 heartbeat(/api/health/jobs)가 잡는다 — 10-operations.md §11.
 */
import { sql } from "drizzle-orm";
import type { OpsAlert } from "./alert";
import { CONSECUTIVE_FAILURES_HIGH, OPS_JOBS, STUCK_RUNNING_MINUTES, type OpsJobName } from "./jobs";
import { opsSystem } from "./system";

export type JobSnapshot = {
  job: OpsJobName;
  lastSuccessAt: Date | null;
  /** 최근 실행부터 과거 순 상태 (최대 CONSECUTIVE_FAILURES_HIGH 개) */
  recentStatuses: ("running" | "succeeded" | "failed")[];
  oldestRunningStartedAt: Date | null;
};

export type HealthSnapshot = {
  now: Date;
  /** 감시가 처음 기록된 시각 — 막 배포한 뒤 "한 번도 안 돈 잡" 을 곧바로 경보하지 않기 위해 */
  monitoringSince: Date | null;
  jobs: JobSnapshot[];
  failedWithdrawals: number;
  staleNotifications: number;
  unprocessedWebhooks: number;
  retentionWaitingNotice: number;
  retentionBlockedStorage: number;
};

const minutesBetween = (a: Date, b: Date) => (a.getTime() - b.getTime()) / 60_000;

export function evaluateHealth(s: HealthSnapshot): OpsAlert[] {
  const occurredAt = s.now.toISOString();
  const alerts: OpsAlert[] = [];
  for (const job of s.jobs) {
    if (job.job === "monitor-jobs") continue; // 자기 자신은 외부 heartbeat 가 본다
    const spec = OPS_JOBS[job.job];
    const reference = job.lastSuccessAt ?? s.monitoringSince;
    if (reference) {
      const age = minutesBetween(s.now, reference);
      if (age > spec.staleCriticalMinutes) alerts.push({ severity: "critical", code: job.lastSuccessAt ? "JOB_STALE" : "JOB_NEVER_SUCCEEDED", job: job.job, count: Math.floor(age), occurredAt });
      else if (age > spec.staleHighMinutes) alerts.push({ severity: "high", code: job.lastSuccessAt ? "JOB_STALE" : "JOB_NEVER_SUCCEEDED", job: job.job, count: Math.floor(age), occurredAt });
    }
    const failures = job.recentStatuses.length >= CONSECUTIVE_FAILURES_HIGH && job.recentStatuses.slice(0, CONSECUTIVE_FAILURES_HIGH).every((st) => st === "failed");
    if (failures) alerts.push({ severity: "high", code: "JOB_CONSECUTIVE_FAILURES", job: job.job, count: CONSECUTIVE_FAILURES_HIGH, occurredAt });
    if (job.oldestRunningStartedAt && minutesBetween(s.now, job.oldestRunningStartedAt) > STUCK_RUNNING_MINUTES) {
      alerts.push({ severity: "high", code: "JOB_STUCK", job: job.job, count: 1, occurredAt });
    }
  }
  if (s.failedWithdrawals > 0) alerts.push({ severity: "high", code: "WITHDRAWAL_FAILED", job: "process-withdrawals", count: s.failedWithdrawals, occurredAt });
  if (s.staleNotifications > 0) alerts.push({ severity: "high", code: "NOTIFICATION_BACKLOG", job: "process-notifications", count: s.staleNotifications, occurredAt });
  if (s.unprocessedWebhooks > 0) alerts.push({ severity: "high", code: "WEBHOOK_UNPROCESSED", job: "process-retention", count: s.unprocessedWebhooks, occurredAt });
  if (s.retentionBlockedStorage > 0) alerts.push({ severity: "high", code: "RETENTION_BLOCKED_STORAGE", job: "process-retention", count: s.retentionBlockedStorage, occurredAt });
  if (s.retentionWaitingNotice > 0) alerts.push({ severity: "normal", code: "RETENTION_NOTICE_PENDING", job: "process-retention", count: s.retentionWaitingNotice, occurredAt });
  return alerts;
}

export async function collectHealth(): Promise<HealthSnapshot> {
  return opsSystem("monitor", async (tx) => {
    const [clock] = await tx.execute(sql`SELECT now() AS now,
        (SELECT min(started_at) FROM ops_job_run WHERE job = 'monitor-jobs') AS since,
        (SELECT count(*) FROM withdrawal_request WHERE status = 'failed')::int AS failed_withdrawals,
        (SELECT count(*) FROM notification_outbox WHERE status IN ('pending', 'processing') AND next_attempt_at < now() - interval '30 minutes')::int AS stale_notifications,
        (SELECT count(*) FROM webhook_event WHERE processed_at IS NULL AND received_at < now() - interval '24 hours')::int AS unprocessed_webhooks,
        (SELECT count(*) FROM booth_retention WHERE status = 'waiting_notice' AND notice_due_at <= now())::int AS waiting_notice,
        (SELECT count(*) FROM booth_retention WHERE status = 'blocked_storage')::int AS blocked_storage
    `) as unknown as { now: string; since: string | null; failed_withdrawals: number; stale_notifications: number; unprocessed_webhooks: number; waiting_notice: number; blocked_storage: number }[];
    const jobs: JobSnapshot[] = [];
    for (const job of Object.keys(OPS_JOBS) as OpsJobName[]) {
      const [summary] = await tx.execute(sql`SELECT
          (SELECT max(finished_at) FROM ops_job_run WHERE job = ${job} AND status = 'succeeded') AS last_success,
          (SELECT min(started_at) FROM ops_job_run WHERE job = ${job} AND status = 'running') AS oldest_running`) as unknown as { last_success: string | null; oldest_running: string | null }[];
      const recent = await tx.execute(sql`SELECT status FROM ops_job_run WHERE job = ${job}
        AND NOT (status = 'running' AND started_at > now() - make_interval(mins => ${STUCK_RUNNING_MINUTES}))
        ORDER BY started_at DESC LIMIT ${CONSECUTIVE_FAILURES_HIGH}`) as unknown as { status: "running" | "succeeded" | "failed" }[];
      jobs.push({
        job,
        lastSuccessAt: summary?.last_success ? new Date(summary.last_success) : null,
        // 오래 멈춘 running 은 실패로 센다
        recentStatuses: recent.map((r) => (r.status === "running" ? "failed" : r.status)),
        oldestRunningStartedAt: summary?.oldest_running ? new Date(summary.oldest_running) : null,
      });
    }
    return {
      now: new Date(clock!.now),
      monitoringSince: clock!.since ? new Date(clock!.since) : null,
      jobs,
      failedWithdrawals: clock!.failed_withdrawals,
      staleNotifications: clock!.stale_notifications,
      unprocessedWebhooks: clock!.unprocessed_webhooks,
      retentionWaitingNotice: clock!.waiting_notice,
      retentionBlockedStorage: clock!.blocked_storage,
    };
  });
}

/** 외부 heartbeat 용 — 감시가 최근에 성공했고 긴급 경보가 없나 */
export async function heartbeat(): Promise<{ ok: boolean; monitorAgeMinutes: number | null; criticalAlerts: number }> {
  return opsSystem("monitor", async (tx) => {
    const [row] = await tx.execute(sql`SELECT
        EXTRACT(EPOCH FROM (now() - (SELECT max(finished_at) FROM ops_job_run WHERE job = 'monitor-jobs' AND status = 'succeeded'))) / 60 AS age,
        (SELECT count(*) FROM ops_alert WHERE severity = 'critical' AND created_at > now() - interval '30 minutes')::int AS critical`) as unknown as { age: number | null; critical: number }[];
    const age = row?.age === null || row?.age === undefined ? null : Math.floor(Number(row.age));
    const monitorFresh = age !== null && age <= OPS_JOBS["monitor-jobs"].staleHighMinutes;
    return { ok: monitorFresh && (row?.critical ?? 0) === 0, monitorAgeMinutes: age, criticalAlerts: row?.critical ?? 0 };
  });
}
