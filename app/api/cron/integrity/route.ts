/**
 * 정합성 감시 — 매시간 (축제 당일은 10분마다).
 *
 * 버그는 조용히 데이터를 망가뜨린다. 사람이 알아채기 전에 시스템이 알아채야 한다.
 *   → docs/10-operations.md §2.2
 *
 * 위반이 있으면 200 + violations 로 돌려주고 **경보를 보낸다** (2026-09-15 · 운영 검증 C).
 *   격리 위반(4·5번) → critical (모든 배포·파기 중단 — 10 §5.4) · 그 밖의 위반 → high
 * 실행마다 ops_job_run 에 위반 건수를 남긴다.
 */
import { withSystem } from "@/lib/db/tx";
import { system } from "@/lib/db/repo";
import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { runJob } from "@/lib/ops/job-run";
import { raiseAlerts } from "@/lib/ops/alert";
import { integrityAlerts } from "@/lib/ops/integrity-alerts";
import type { IntegrityViolation } from "@/lib/db/repo/system";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);

  try {
    let found: IntegrityViolation[] = [];
    const run = await runJob("integrity", async () => {
      found = await withSystem((tx) => system.checkIntegrity(tx));
      return {
        processed: found.length,
        details: { violations: found.reduce((sum, v) => sum + v.count, 0), isolationBroken: found.some((v) => v.isolation) },
      };
    });
    if (!run.ok) {
      console.error(JSON.stringify({ job: "integrity", error: run.errorCode }));
      await raiseAlerts([{ severity: "high", code: "JOB_FAILED", job: "integrity", count: 1, occurredAt: new Date().toISOString(), runId: run.runId }]);
      return Response.json({ ok: false, violations: [] }, { status: 500 });
    }
    const isolationBroken = found.some((v) => v.isolation);
    if (found.length > 0) {
      // 격리 위반(4·5번)은 최우선 대응 대상이다. → 10 §5.4
      console.error(JSON.stringify({ job: "integrity", severity: isolationBroken ? "critical" : "high", violations: found }));
      await raiseAlerts(integrityAlerts(found, run.runId, new Date().toISOString()));
    }
    return Response.json({ ok: found.length === 0, isolationBroken, violations: found }, { status: 200 });
  } catch (e) {
    console.error(JSON.stringify({ job: "integrity", error: e instanceof Error ? e.name : "unknown" }));
    return Response.json({ ok: false, violations: [] }, { status: 500 });
  }
}
