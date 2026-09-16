/**
 * 그로블 결제 웹훅 — 받는 곳.
 *
 * 로직은 `lib/billing/receive.ts` 에 있다. 여기서는 응답만 만들고,
 * **응답을 보낸 뒤**(`after`) 방금 저장한 이벤트 한 건을 처리한다 — 10초 응답 규칙을 지키면서도
 * 이용권 반영이 cron 주기에 묶이지 않게. 실패·누락은 cron 이 다시 집는다.
 *
 * ⚠️ 이 경로에서 리다이렉트가 생기면 **모든 웹훅이 재시도 없이 최종 실패**한다.
 *    트레일링 슬래시 주의 — 등록 전에 `curl -i` 로 3xx 가 없는지 확인한다. (03-pricing §5.4 규칙 2)
 */
import { after } from "next/server";
import { receiveGrobleWebhook } from "@/lib/billing/receive";
import { processEventNow } from "@/lib/billing/process-event";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const outcome = await receiveGrobleWebhook(req);
  if (outcome.status === 200 && outcome.eventRowId) {
    const eventRowId = outcome.eventRowId;
    // 처리 중 오류가 나도 응답은 이미 나갔다. 실패한 이벤트는 다음 시도 시각이 잡혀 cron 이 다시 집는다.
    after(async () => {
      try {
        await processEventNow(eventRowId);
      } catch {
        // 여기서 로그에 남길 것이 없다 — 오류 코드는 webhook_event.error_code 에 적힌다.
      }
    });
  }
  return Response.json(outcome.body, { status: outcome.status });
}
