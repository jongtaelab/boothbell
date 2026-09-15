import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { processNotifications } from "@/lib/notify/process";
import { runJob } from "@/lib/ops/job-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * 문자 outbox 처리 — 매분. 실행마다 ops_job_run 기록 (문자 발송이 꺼져 있어도 "돌았다" 는 남긴다).
 * 매분 도는 잡이라 실패마다 경보를 보내지 않는다 — 연속 실패·지연은 monitor-jobs 가 한 번에 알린다.
 */
export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);
  try {
    const run = await runJob("process-notifications", async () => {
      const result = await processNotifications();
      return {
        processed: result.processed,
        details: { disabled: result.disabled, sent: result.sent, failed: result.failed, retried: result.retried, skipped: result.skipped },
      };
    });
    if (!run.ok) {
      console.error(JSON.stringify({ job: "process-notifications", error: run.errorCode }));
      return Response.json({ ok: false }, { status: 500 });
    }
    console.info(JSON.stringify({ job: "process-notifications", processed: run.outcome.processed, ...run.outcome.details }));
    return Response.json({ ok: true, processed: run.outcome.processed, ...run.outcome.details });
  } catch (error) {
    console.error(JSON.stringify({ job: "process-notifications", error: error instanceof Error ? error.name : "unknown" }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
