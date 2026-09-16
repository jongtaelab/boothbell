import "server-only";

import { billing } from "@/lib/db/repo";
import { billingSystem } from "./system";
import { applyGrobleEvent } from "./service";
import type { SanitizedEvent } from "./sanitize-event";

/**
 * 저장된 웹훅 이벤트를 **하나씩** 처리한다.
 *
 * 수신(receive.ts)과 나눈 이유는 03-pricing §5.4 규칙 3 — 그로블에는 10초 안에 답해야 한다.
 * 정상 경로는 응답을 보낸 뒤 곧바로 한 번 부르고(route 의 `after`), 실패·누락은 cron 이 다시 집는다.
 *
 * 한 이벤트 = 한 트랜잭션. 이용권·거래 원장·메일 예약·처리 표시가 함께 커밋되거나 함께 취소된다.
 */
export type ProcessSummary = {
  claimed: number;
  applied: number;
  ignored: number;
  conflicts: number;
  retries: number;
  /** 24시간 동안 이을 결제를 찾지 못해 재시도를 멈춘 건 — 사람이 그로블 거래와 대조한다 */
  unmatched: number;
};

const EMPTY: ProcessSummary = { claimed: 0, applied: 0, ignored: 0, conflicts: 0, retries: 0, unmatched: 0 };

/** 최대 `limit` 건. 정상 경로에서는 1건만 부른다. */
export async function processPendingEvents(limit = 20, eventRowId?: string): Promise<ProcessSummary> {
  const summary = { ...EMPTY };
  for (let i = 0; i < limit; i += 1) {
    const done = await billingSystem("processEvent", async (tx) => {
      const pending = await billing.claimPendingEvent(tx, eventRowId);
      if (!pending) return false;
      summary.claimed += 1;

      const event = pending.payload as SanitizedEvent;
      // 저장할 때 정제를 지났지만, 옛 행이나 손상된 행이 섞일 수 있으므로 최소한만 다시 본다.
      if (!event || typeof event.merchantUid !== "string" || typeof event.occurredAt !== "string") {
        await billing.markEventProcessed(tx, pending.id, "MALFORMED_EVENT");
        summary.ignored += 1;
        return true;
      }

      const outcome = await applyGrobleEvent(tx, event);
      if (outcome.result === "retry" && pending.expired) {
        // 하루를 기다려도 이을 결제가 없다. 부스벨을 거치지 않은 결제·그로블 테스트 웹훅 등이다.
        // 영원히 재시도하면 감시 화면에 조용히 쌓이기만 하므로, 닫고 경보로 사람에게 넘긴다.
        await billing.markEventProcessed(tx, pending.id, `UNMATCHED_${outcome.code.replace("UNKNOWN_", "")}`);
        summary.unmatched += 1;
        return true;
      }
      if (outcome.result === "retry") {
        // 아직 우리 결제와 잇지 못했다. 웹훅이 결제 시작보다 먼저 왔을 수 있다.
        await billing.markEventRetry(tx, pending.id, outcome.code);
        summary.retries += 1;
        return true;
      }
      await billing.markEventProcessed(
        tx,
        pending.id,
        outcome.result === "conflict" ? outcome.code : null,
      );
      if (outcome.result === "applied") summary.applied += 1;
      else if (outcome.result === "conflict") summary.conflicts += 1;
      else summary.ignored += 1;
      return true;
    });
    if (!done) break;
    if (eventRowId) break;
  }
  return summary;
}

/** 수신 직후 그 이벤트 한 건만 처리한다. 응답을 막지 않는 자리(`after`)에서 부른다. */
export async function processEventNow(eventRowId: string): Promise<ProcessSummary> {
  return processPendingEvents(1, eventRowId);
}
