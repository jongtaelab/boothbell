import "server-only";

/**
 * cron 실행 원장 — 시작·끝·처리 건수·오류 코드만 남긴다.
 *
 * ★ 원문 오류 메시지를 저장하지 않는다. 드라이버 오류에는 쿼리 값(전화번호 암호문 등)이 섞일 수 있다.
 *   DomainError 면 그 code, 아니면 오류 클래스 이름만 (예: PostgresError).
 * ★ details 에는 숫자·참거짓만 넣는다 (tests/ops-retention.test.ts 가 막는다).
 */
import { sql } from "drizzle-orm";
import { DomainError } from "@/lib/db/context";
import type { OpsJobName } from "./jobs";
import { opsSystem } from "./system";

export type JobDetails = Record<string, number | boolean>;
/** errorCode 가 있으면 처리 건수·details 를 남긴 채 failed 로 기록한다 (일부 데이터군만 실패한 경우) */
export type JobOutcome = { processed: number; details?: JobDetails; errorCode?: string };
/** runId 가 null 이면 원장을 쓰지 못한 실행이다 (잡 자체는 돌았다) */
export type JobRunResult<T extends JobOutcome> =
  | { ok: true; runId: string | null; outcome: T }
  | { ok: false; runId: string | null; errorCode: string };

/** 원장에 넣어도 되는 오류 코드로 줄인다 */
export function safeErrorCode(error: unknown): string {
  const raw = error instanceof DomainError ? error.code : error instanceof Error ? error.name : "UNKNOWN";
  const cleaned = raw.replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 80);
  return cleaned || "UNKNOWN";
}

/** details 에서 숫자·참거짓이 아닌 값을 버린다 */
export function safeDetails(details: Record<string, unknown> | undefined): JobDetails | null {
  if (!details) return null;
  const out: JobDetails = {};
  for (const [key, value] of Object.entries(details)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(key)) continue;
    if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) out[key] = value;
  }
  return out;
}

/**
 * 원장 쓰기는 **잡을 막지 않는다.** 원장은 관측용이고 잡(전화번호 파기·탈퇴 처리)은 법적·운영 의무다.
 * 원장 테이블이 없거나(앱을 SQL 보다 먼저 배포한 사이) DB 가 잠깐 거부해도 잡은 그대로 돌리고,
 * 원장 실패는 구조화 로그로만 남긴다 (2026-09-15 병합 검증에서 발견 — 원래는 원장 INSERT 실패가 잡 전체를 막았다).
 */
async function ledger<T>(job: OpsJobName, step: "start" | "finish", write: () => Promise<T>): Promise<T | null> {
  try {
    return await write();
  } catch (error) {
    console.error(JSON.stringify({ job, opsLedger: step, error: safeErrorCode(error) }));
    return null;
  }
}

export async function runJob<T extends JobOutcome>(job: OpsJobName, fn: (runId: string | null) => Promise<T>): Promise<JobRunResult<T>> {
  const runId = await ledger(job, "start", () => opsSystem("jobRun", async (tx) => {
    const rows = await tx.execute(sql`INSERT INTO ops_job_run (job) VALUES (${job}) RETURNING id`);
    return (rows as unknown as { id: string }[])[0]!.id;
  }));
  try {
    const outcome = await fn(runId);
    const processed = Math.max(0, Math.floor(Number(outcome.processed) || 0));
    const details = safeDetails(outcome.details);
    const partialFailure = outcome.errorCode ? (outcome.errorCode.replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 80) || "PARTIAL_FAILURE") : null;
    if (runId) {
      await ledger(job, "finish", () => opsSystem("jobRun", (tx) => tx.execute(sql`
        UPDATE ops_job_run SET status = ${partialFailure ? "failed" : "succeeded"}, finished_at = clock_timestamp(),
          processed = ${processed}, error_code = ${partialFailure},
          details = ${details === null ? null : JSON.stringify(details)}::jsonb
        WHERE id = ${runId}`)));
    }
    return partialFailure ? { ok: false, runId, errorCode: partialFailure } : { ok: true, runId, outcome };
  } catch (error) {
    const errorCode = safeErrorCode(error);
    if (runId) {
      await ledger(job, "finish", () => opsSystem("jobRun", (tx) => tx.execute(sql`
        UPDATE ops_job_run SET status = 'failed', finished_at = clock_timestamp(), error_code = ${errorCode}
        WHERE id = ${runId}`)));
    }
    return { ok: false, runId, errorCode };
  }
}
