/**
 * 공모전 심사 부스 하루 영업 — 매일 한국 11:30 (UTC 02:30) 1회.
 *
 * SHARED_REVIEW_BOOTH_IDS 부스에 그날 영업(전날 마감 → 오늘 시작 → 오전 주문 12건 → 일부 진행)을 채운다.
 * 이용권이 끝난 부스는 건너뛰므로 심사 종료(이용권 09-30) 뒤에는 아무것도 하지 않는다. 환경변수를 비우면 즉시 멈춘다.
 * → lib/domain/review-booth/service.ts · claude/in-progress/2026-09-18_공모전_심사용_계정_안내창/06_자동_영업_계획.md
 * 실행마다 ops_job_run 에 기록하고, 실패하면 high 경보.
 */
import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { runReviewBoothDaily } from "@/lib/domain/review-booth/service";
import { raiseAlerts } from "@/lib/ops/alert";
import { runJob } from "@/lib/ops/job-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);

  try {
    const run = await runJob("review-booth", async () => {
      const results = await runReviewBoothDaily();
      return {
        processed: results.reduce((sum, r) => sum + r.created, 0),
        details: {
          booths: results.length,
          skipped: results.filter((r) => r.skipped).length,
          closedDays: results.filter((r) => r.closed).length,
          openedDays: results.filter((r) => r.opened).length,
          completedSales: results.reduce((sum, r) => sum + r.completedSales, 0),
        },
      };
    });
    if (!run.ok) {
      console.error(JSON.stringify({ job: "review-booth", error: run.errorCode }));
      await raiseAlerts([{ severity: "high", code: "JOB_FAILED", job: "review-booth", count: 1, occurredAt: new Date().toISOString(), runId: run.runId }]);
      return Response.json({ ok: false }, { status: 500 });
    }
    console.info(JSON.stringify({ job: "review-booth", created: run.outcome.processed, ...run.outcome.details }));
    return Response.json({ ok: true, created: run.outcome.processed, ...run.outcome.details }, { status: 200 });
  } catch (e) {
    console.error(JSON.stringify({ job: "review-booth", error: e instanceof Error ? e.name : "unknown" }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
