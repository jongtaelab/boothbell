/**
 * 결제 웹훅 처리 — 5분마다 (재시도·누락 전용).
 *
 * 정상 경로는 수신 라우트가 응답 뒤에 바로 처리한다. 이 잡은 그때 실패했거나
 * (아직 결제 시작이 도착하지 않아) 미뤄 둔 이벤트를 다시 집는다.
 *   → docs/03-pricing.md §5.4 규칙 3 · 그로블 폴더 02 §8
 *
 * 결제 완료인데 이용권이 없는 상태로 오래 남아 있으면 정합성 감시(integrity)가 따로 잡는다.
 */
import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { processPendingEvents } from "@/lib/billing/process-event";
import { runJob } from "@/lib/ops/job-run";
import { raiseAlerts } from "@/lib/ops/alert";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);

  const run = await runJob("process-webhooks", async () => {
    const summary = await processPendingEvents(50);
    return {
      processed: summary.applied,
      details: {
        claimed: summary.claimed,
        applied: summary.applied,
        ignored: summary.ignored,
        conflicts: summary.conflicts,
        retries: summary.retries,
        unmatched: summary.unmatched,
      },
    };
  });

  if (!run.ok) {
    console.error(JSON.stringify({ job: "process-webhooks", error: run.errorCode }));
    await raiseAlerts([{
      severity: "high", code: "JOB_FAILED", job: "process-webhooks", count: 1,
      occurredAt: new Date().toISOString(), runId: run.runId,
    }]);
    return Response.json({ ok: false }, { status: 500 });
  }

  const conflicts = run.outcome.details?.conflicts ?? 0;
  if (typeof conflicts === "number" && conflicts > 0) {
    // 돈은 들어왔는데 금액·상품이 우리 기대와 다르다. 사람이 그로블 거래와 대조해야 한다.
    await raiseAlerts([{
      severity: "high", code: "BILLING_CONFLICT", job: "process-webhooks", count: conflicts,
      occurredAt: new Date().toISOString(), runId: run.runId,
    }]);
  }
  const unmatched = run.outcome.details?.unmatched ?? 0;
  if (typeof unmatched === "number" && unmatched > 0) {
    // 하루 동안 우리 결제와 잇지 못했다. 돈이 들어왔는데 이용권이 없는 손님일 수 있다.
    await raiseAlerts([{
      severity: "high", code: "BILLING_UNMATCHED", job: "process-webhooks", count: unmatched,
      occurredAt: new Date().toISOString(), runId: run.runId,
    }]);
  }
  return Response.json({ ok: true, ...run.outcome.details }, { status: 200 });
}
