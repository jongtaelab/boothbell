/**
 * 잡 감시 — 10분마다. 실행 원장으로 무실행·연속 실패·멈춤·적체를 찾아 경보한다.
 * 같은 잡·코드는 억제 시간(lib/ops/alert.ts SUPPRESS_MINUTES) 안에 다시 보내지 않는다.
 * 이 잡 자체가 멈추면 외부 heartbeat(/api/health/jobs)가 잡는다. → docs/10-operations.md §11
 */
import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { runJob } from "@/lib/ops/job-run";
import { raiseAlerts } from "@/lib/ops/alert";
import { collectHealth, evaluateHealth } from "@/lib/ops/monitor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);
  try {
    const run = await runJob("monitor-jobs", async (runId) => {
      const alerts = evaluateHealth(await collectHealth()).map((a) => ({ ...a, runId }));
      const raised = await raiseAlerts(alerts);
      return { processed: alerts.length, details: raised };
    });
    if (!run.ok) {
      console.error(JSON.stringify({ job: "monitor-jobs", error: run.errorCode }));
      return Response.json({ ok: false }, { status: 500 });
    }
    return Response.json({ ok: true, alerts: run.outcome.processed, ...run.outcome.details });
  } catch (e) {
    console.error(JSON.stringify({ job: "monitor-jobs", error: e instanceof Error ? e.name : "unknown" }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
