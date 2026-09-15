import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { processDueWithdrawals } from "@/lib/withdrawal";
import { runJob } from "@/lib/ops/job-run";
import { raiseAlerts } from "@/lib/ops/alert";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** 기한이 된 탈퇴 요청 처리 — 매시간. 실행마다 ops_job_run 기록 · 실패 시 high 경보 (적체는 monitor-jobs 가 본다) */
export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);
  try {
    const run = await runJob("process-withdrawals", async () => ({ processed: await processDueWithdrawals() }));
    if (!run.ok) {
      console.error(JSON.stringify({ job: "process-withdrawals", error: run.errorCode }));
      await raiseAlerts([{ severity: "high", code: "JOB_FAILED", job: "process-withdrawals", count: 1, occurredAt: new Date().toISOString(), runId: run.runId }]);
      return Response.json({ ok: false, completed: 0 }, { status: 500 });
    }
    console.info(JSON.stringify({ job: "process-withdrawals", completed: run.outcome.processed }));
    return Response.json({ ok: true, completed: run.outcome.processed });
  } catch (e) {
    console.error(JSON.stringify({ job: "process-withdrawals", error: e instanceof Error ? e.name : "unknown" }));
    return Response.json({ ok: false, completed: 0 }, { status: 500 });
  }
}
