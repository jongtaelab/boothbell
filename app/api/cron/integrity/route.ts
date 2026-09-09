/**
 * 정합성 감시 — 매시간 (축제 당일은 10분마다).
 *
 * 버그는 조용히 데이터를 망가뜨린다. 사람이 알아채기 전에 시스템이 알아채야 한다.
 *   → docs/10-operations.md §2.2
 *
 * 위반이 있으면 200 + violations 로 돌려준다.
 * **알림 채널이 아직 없다** (10 §9 미정). 지금은 응답과 로그로만 남는다.
 */
import { withSystem } from "@/lib/db/tx";
import { system } from "@/lib/db/repo";
import { checkCronAuth, guardResponse } from "@/lib/api/guard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);

  try {
    const violations = await withSystem((tx) => system.checkIntegrity(tx));
    const isolationBroken = violations.some((v) => v.isolation);

    if (violations.length > 0) {
      // 격리 위반(4·5번)은 최우선 대응 대상이다. → 10 §5.4
      console.error(JSON.stringify({
        job: "integrity",
        severity: isolationBroken ? "critical" : "high",
        violations,
      }));
    }

    return Response.json(
      { ok: violations.length === 0, isolationBroken, violations },
      { status: 200 },
    );
  } catch (e) {
    console.error(JSON.stringify({
      job: "integrity",
      error: e instanceof Error ? e.message : "unknown",
    }));
    return Response.json({ ok: false, violations: [] }, { status: 500 });
  }
}
