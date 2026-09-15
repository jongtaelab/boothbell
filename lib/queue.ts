/**
 * 대기번호 발급.
 * 출처: docs/05-data-model.md §5
 *
 * MAX+1 + FOR UPDATE 는 쓰지 않는다. "아직 없는 행"은 잠기지 않아서
 * 키오스크 2대가 동시에 주문하면 같은 번호가 나온다 (팬텀 리드).
 * 단일 원자적 UPSERT 로 DB 가 직렬화하게 한다.
 *
 * serviceDate 는 시각으로 계산하지 않는다. 열린 business_day 의 service_date 를
 * 그대로 받는다 (D-068). 영업 시작 = 새 service_date = 1번부터.
 */
import { sql } from "drizzle-orm";
import { DomainError } from "./db/context";
import type { Tx } from "./db/tx";

/** 세 자리를 넘으면 입금자명으로 쓰기 불편하다. 999 에서 1로 순환한다. */
export const QUEUE_MAX = 999;

/**
 * @param serviceDate 열린 영업일의 service_date (YYYY-MM-DD). business_day 에서 가져온다.
 */
export async function nextQueueNumber(
  tx: Tx, serviceDate: string,
): Promise<number> {
  const rows = await tx.execute<{ last_number: number }>(sql`
    INSERT INTO queue_counter (booth_id, service_date, last_number)
    VALUES (current_setting('app.booth_id', true)::uuid, ${serviceDate}, 1)
    ON CONFLICT (booth_id, service_date)
    DO UPDATE SET last_number =
      CASE WHEN queue_counter.last_number >= ${QUEUE_MAX}
           THEN 1 ELSE queue_counter.last_number + 1 END
    RETURNING last_number
  `);
  const n = (rows as unknown as Array<{ last_number: number }>)[0]?.last_number;
  if (typeof n !== "number") throw new DomainError("대기번호 발급에 실패했습니다.", { code: "QUEUE_NUMBER_FAILED", status: 500 });
  return n;
}
