/**
 * 대기번호 발급.
 * 출처: docs/05-data-model.md §5
 *
 * MAX+1 + FOR UPDATE 는 쓰지 않는다. "아직 없는 행"은 잠기지 않아서
 * 키오스크 2대가 동시에 주문하면 같은 번호가 나온다 (팬텀 리드).
 * 단일 원자적 UPSERT 로 DB 가 직렬화하게 한다.
 */
import { sql } from "drizzle-orm";
import type { Tx } from "./db/tx";

/** 세 자리를 넘으면 입금자명으로 쓰기 불편하다. 999 에서 1로 순환한다. */
export const QUEUE_MAX = 999;

export async function nextQueueNumber(
  tx: Tx, boothId: string, serviceDate: string,
): Promise<number> {
  const rows = await tx.execute<{ last_number: number }>(sql`
    INSERT INTO queue_counter (booth_id, service_date, last_number)
    VALUES (${boothId}, ${serviceDate}, 1)
    ON CONFLICT (booth_id, service_date)
    DO UPDATE SET last_number =
      CASE WHEN queue_counter.last_number >= ${QUEUE_MAX}
           THEN 1 ELSE queue_counter.last_number + 1 END
    RETURNING last_number
  `);
  const n = (rows as unknown as Array<{ last_number: number }>)[0]?.last_number;
  if (typeof n !== "number") throw new Error("대기번호 발급에 실패했습니다.");
  return n;
}

/**
 * 영업일 계산.
 * 자정을 넘겨 여는 축제가 있어서 business_day_start(기본 05:00) 기준으로 자른다.
 * 새벽 2시 주문은 전날 영업일에 속한다.
 */
export function serviceDateOf(now: Date, businessDayStart: string, tz = "Asia/Seoul"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const y = get("year"), m = get("month"), d = get("day");
  const hh = Number(get("hour")), mm = Number(get("minute"));

  const [sh = "5", sm = "0"] = businessDayStart.split(":");
  const startMin = Number(sh) * 60 + Number(sm);
  if (hh * 60 + mm >= startMin) return `${y}-${m}-${d}`;

  const prev = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  prev.setUTCDate(prev.getUTCDate() - 1);
  return prev.toISOString().slice(0, 10);
}
