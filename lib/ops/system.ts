import "server-only";

/**
 * 운영 원장·보존 파기의 격리 예외 — 이 파일 한 곳으로만 system 문맥을 연다.
 *
 * cron 실행 기록(ops_job_run)·경보(ops_alert)는 부스에 속하지 않고, 보존 기한 파기는 모든 부스의
 * 기한 지난 행을 고른다. 대상 ID 를 밖에서 받지 않고 DB 의 기한 조건으로만 고른다 (설계 §7-4).
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_운영_검증_관리자_보존_복구!/02_설계.md §4
 */
import { withSystem, type Tx } from "@/lib/db/tx";

export const OPS_SYSTEM_EXCEPTIONS = ["jobRun", "alert", "monitor", "retention"] as const;
type OpsSystemException = (typeof OPS_SYSTEM_EXCEPTIONS)[number];

export function opsSystem<T>(who: OpsSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
