/**
 * 헬스체크.
 *
 * 목적이 두 개다.
 *  1. 살아 있는지 확인
 *  2. **무료 플랜 자동 정지 방지** — Supabase 무료는 1주일 미사용 시 멈춘다.
 *     그래서 **DB 를 실제로 건드려야 한다.** 앱만 깨우면 정지를 못 막는다.
 *     → docs/08-architecture.md §4.3 · 주 1회 cron
 *
 * 공개 엔드포인트다. 버전·호스트·연결 정보 같은 것을 흘리지 않는다.
 */
import { withSystem } from "@/lib/db/tx";
import { system } from "@/lib/db/repo";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const startedAt = Date.now();
  try {
    const alive = await withSystem((tx) => system.ping(tx));
    return Response.json(
      { ok: alive, db: alive, ms: Date.now() - startedAt },
      { status: alive ? 200 : 503, headers: { "cache-control": "no-store" } },
    );
  } catch {
    // 원인을 밖으로 흘리지 않는다. 상세는 서버 로그에서 본다.
    return Response.json(
      { ok: false, db: false, ms: Date.now() - startedAt },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
