/**
 * 손님 전화번호 파기 — 일 1회.
 *
 * 마감한 영업일  : 마감 후 7일 (business_day.phone_purge_at)
 * 마감 안 한 영업일: 주문일 + 7일
 *   → docs/11-legal-privacy.md §4.1
 *
 * ★ 전화번호는 로그에 남기지 않는다. 지운 건수만 남긴다. (10 §1.3)
 * 이 잡이 실패하면 docs/10-operations.md §2.2-6 이 다음 시간에 잡아낸다.
 * 실행마다 ops_job_run 에 기록하고, 실패하면 곧바로 high 경보 (2026-09-15 · 운영 검증 C).
 */
import { withSystem } from "@/lib/db/tx";
import { system } from "@/lib/db/repo";
import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { runJob } from "@/lib/ops/job-run";
import { raiseAlerts } from "@/lib/ops/alert";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);

  try {
    const run = await runJob("purge-phones", async () => {
      const purged = await withSystem((tx) => system.purgeExpiredPhones(tx));
      return { processed: purged };
    });
    if (!run.ok) {
      console.error(JSON.stringify({ job: "purge-phones", error: run.errorCode }));
      await raiseAlerts([{ severity: "high", code: "JOB_FAILED", job: "purge-phones", count: 1, occurredAt: new Date().toISOString(), runId: run.runId }]);
      return Response.json({ ok: false, purged: 0 }, { status: 500 });
    }
    console.info(JSON.stringify({ job: "purge-phones", purged: run.outcome.processed }));
    return Response.json({ ok: true, purged: run.outcome.processed }, { status: 200 });
  } catch (e) {
    console.error(JSON.stringify({ job: "purge-phones", error: e instanceof Error ? e.name : "unknown" }));
    return Response.json({ ok: false, purged: 0 }, { status: 500 });
  }
}
