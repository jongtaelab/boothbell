/**
 * 그로블 결제 웹훅 — 받는 곳.
 *
 * 로직은 `lib/billing/receive.ts` 에 있다. 여기서는 응답만 만든다.
 * ⚠️ 이 경로에서 리다이렉트가 생기면 **모든 웹훅이 재시도 없이 최종 실패**한다.
 *    트레일링 슬래시 주의 — 등록 전에 `curl -i` 로 3xx 가 없는지 확인한다. (03-pricing §5.4 규칙 2)
 */
import { receiveGrobleWebhook } from "@/lib/billing/receive";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const outcome = await receiveGrobleWebhook(req);
  return Response.json(outcome.body, { status: outcome.status });
}
