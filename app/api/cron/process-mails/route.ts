/**
 * 거래성 메일 발송 — 10분마다.
 *
 * 예약은 결제 처리와 같은 트랜잭션에서 끝난다. 이 잡은 **보내기만** 한다.
 * 메일이 늦거나 실패해도 결제·이용권은 그대로다 — 상태의 정본은 내 이용권 화면이다.
 *   → 그로블 폴더 02 §10
 *
 * ★ RESEND_API_KEY 가 없으면 아무것도 보내지 않고 대기열에 그대로 둔다.
 */
import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { processEmailOutbox } from "@/lib/mail/outbox";
import { runJob } from "@/lib/ops/job-run";
import { raiseAlerts } from "@/lib/ops/alert";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);

  const run = await runJob("process-mails", async () => {
    const summary = await processEmailOutbox(20);
    return {
      processed: summary.sent,
      details: { claimed: summary.claimed, sent: summary.sent, failed: summary.failed, skipped: summary.skipped },
    };
  });

  if (!run.ok) {
    console.error(JSON.stringify({ job: "process-mails", error: run.errorCode }));
    await raiseAlerts([{
      severity: "high", code: "JOB_FAILED", job: "process-mails", count: 1,
      occurredAt: new Date().toISOString(), runId: run.runId,
    }]);
    return Response.json({ ok: false }, { status: 500 });
  }
  return Response.json({ ok: true, ...run.outcome.details }, { status: 200 });
}
