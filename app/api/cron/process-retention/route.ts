/**
 * 보존 기한 파기 — 일 1회 (04:30 UTC, 전화번호 파기 30분 뒤).
 *
 * 데이터군별 기한·방식은 lib/retention/policy.ts · process.ts 가 정본이다.
 * 응답·로그에는 데이터군별 건수만 남긴다. 일부 데이터군이 실패하면 원장은 failed(건수 유지) + high 경보.
 * 미처리 웹훅·통지 대기 같은 "지우지 않은 것" 은 monitor-jobs 가 경보한다.
 * → docs/10-operations.md §11 · docs/11-legal-privacy.md §4
 */
import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { runJob } from "@/lib/ops/job-run";
import { raiseAlerts } from "@/lib/ops/alert";
import { processRetention } from "@/lib/retention/process";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);
  try {
    const run = await runJob("process-retention", async () => {
      const counts = await processRetention();
      // 지운 행 수만 합친다 — 실패한 군 수·지우지 않고 남긴 건수(미처리 웹훅·통지 대기)는 details 에만
      const kept = new Set(["failedGroups", "webhookUnprocessedExpired", "boothsWaitingNotice"]);
      const processed = Object.entries(counts).filter(([key]) => !kept.has(key)).reduce((sum, [, n]) => sum + n, 0);
      const failedGroups = counts.failedGroups;
      return {
        processed,
        details: counts,
        errorCode: failedGroups > 0 ? "RETENTION_GROUP_FAILED" : undefined,
      };
    });
    if (!run.ok) {
      console.error(JSON.stringify({ job: "process-retention", error: run.errorCode }));
      await raiseAlerts([{ severity: "high", code: run.errorCode === "RETENTION_GROUP_FAILED" ? "RETENTION_GROUP_FAILED" : "JOB_FAILED", job: "process-retention", count: 1, occurredAt: new Date().toISOString(), runId: run.runId }]);
      return Response.json({ ok: false }, { status: 500 });
    }
    console.info(JSON.stringify({ job: "process-retention", processed: run.outcome.processed, ...run.outcome.details }));
    return Response.json({ ok: true, processed: run.outcome.processed, ...run.outcome.details });
  } catch (e) {
    console.error(JSON.stringify({ job: "process-retention", error: e instanceof Error ? e.name : "unknown" }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
