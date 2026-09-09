/**
 * 손님 전화번호 파기 — 일 1회.
 *
 * 마감한 영업일  : 마감 후 7일 (business_day.phone_purge_at)
 * 마감 안 한 영업일: 주문일 + 7일
 *   → docs/11-legal-privacy.md §4.1
 *
 * ★ 전화번호는 로그에 남기지 않는다. 지운 건수만 남긴다. (10 §1.3)
 * 이 잡이 실패하면 docs/10-operations.md §2.2-6 이 다음 시간에 잡아낸다.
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
    const purged = await withSystem((tx) => system.purgeExpiredPhones(tx));
    console.info(JSON.stringify({ job: "purge-phones", purged }));
    return Response.json({ ok: true, purged }, { status: 200 });
  } catch (e) {
    console.error(JSON.stringify({
      job: "purge-phones",
      error: e instanceof Error ? e.message : "unknown",
    }));
    return Response.json({ ok: false, purged: 0 }, { status: 500 });
  }
}
