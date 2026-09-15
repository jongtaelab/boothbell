/**
 * 외부 heartbeat — 업타임 감시 서비스가 5~10분마다 부른다 (Authorization: Bearer OPS_HEARTBEAT_SECRET).
 *
 * 200 : 잡 감시(monitor-jobs)가 30분 안에 성공했고, 최근 30분에 긴급 경보가 없다
 * 503 : 감시가 멈췄거나(= Vercel cron 전체가 멈췄을 수 있다) 긴급 경보가 있다 / 비밀이 설정되지 않았다
 *
 * 앱 안의 감시는 자기 자신이 멈춘 것을 알릴 수 없다. 이 주소를 **바깥**에서 불러야 "cron 무실행" 이 잡힌다.
 * 숫자 두 개만 돌려준다. → docs/10-operations.md §11
 */
import { checkHeartbeatAuth, guardResponse } from "@/lib/api/guard";
import { heartbeat } from "@/lib/ops/monitor";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const guard = checkHeartbeatAuth(req);
  if (!guard.ok) return guardResponse(guard);
  try {
    const beat = await heartbeat();
    return Response.json(beat, { status: beat.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, monitorAgeMinutes: null, criticalAlerts: 0 }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
