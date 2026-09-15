/**
 * 시스템 저장소 — 부스에 속하지 않는 작업.
 *
 * 헬스체크 · 전화번호 파기 · 정합성 감시.
 * 전부 withSystem() 안에서 부른다. 특정 부스의 데이터가 아니다.
 *
 * 출처: docs/10-operations.md §2.2 · docs/11-legal-privacy.md §4
 */
import "server-only";

import { sql } from "drizzle-orm";
import type { Tx } from "../tx";

/** DB 가 살아 있나. 무료 플랜 정지 방지 cron 이 이걸 부른다 (08 §4.3). */
export async function ping(tx: Tx): Promise<boolean> {
  const rows = await tx.execute(sql`SELECT 1 AS ok`);
  return (rows as unknown as { ok: number }[]).length > 0;
}

/**
 * 기한이 지난 손님 전화번호를 지운다.
 *
 * 마감한 영업일  : business_day.phone_purge_at (= closed_at + 7일)
 * 마감 안 한 영업일: 주문일 + 7일   ← 마감을 안 하고 퇴근한 경우
 *
 * ★ 두 경우를 모두 지워야 한다. 미마감을 빼먹으면 번호가 영원히 남는다.
 *   보유 기간 위반이다. → docs/11-legal-privacy.md §4.1
 *
 * 전화번호는 로그에 남기지 않는다. 지운 건수만 돌려준다.
 */
export async function purgeExpiredPhones(tx: Tx): Promise<number> {
  const rows = await tx.execute(sql`
    UPDATE "order" o
       SET phone_enc = NULL, notify_consent = false
      FROM business_day d
     WHERE d.booth_id = o.booth_id
       AND d.service_date = o.service_date
       AND o.phone_enc IS NOT NULL
       AND COALESCE(d.phone_purge_at, o.created_at + interval '7 days') < now()
    RETURNING o.id
  `);
  return (rows as unknown as unknown[]).length;
}

/** 정합성 위반 1건 */
export type IntegrityViolation = {
  /** docs/10-operations.md §2.2 의 번호 */
  check: number;
  name: string;
  count: number;
  /** 격리가 깨졌다는 신호 — 최우선 대응 */
  isolation: boolean;
};

/**
 * 정합성 감시 7종 — docs/10-operations.md §2.2 를 그대로 옮겼다.
 * 하나라도 0행이 아니면 위반이다. 4·5 번은 격리가 깨졌다는 신호다.
 */
export async function checkIntegrity(tx: Tx): Promise<IntegrityViolation[]> {
  const queries: { check: number; name: string; isolation: boolean; q: ReturnType<typeof sql> }[] = [
    { check: 1, name: "대기번호 중복", isolation: false, q: sql`
        SELECT 1 FROM "order" GROUP BY booth_id, service_date, queue_number HAVING count(*) > 1` },
    { check: 2, name: "금액 불일치", isolation: false, q: sql`
        SELECT o.id FROM "order" o
        JOIN (SELECT order_id, SUM(subtotal) s FROM order_item GROUP BY 1) i ON i.order_id = o.id
        WHERE o.total_amount <> i.s` },
    { check: 3, name: "고아 주문항목", isolation: false, q: sql`
        SELECT oi.id FROM order_item oi
        LEFT JOIN "order" o ON o.id = oi.order_id WHERE o.id IS NULL` },
    { check: 4, name: "기기와 주문의 부스 불일치", isolation: true, q: sql`
        SELECT o.id FROM "order" o JOIN kiosk k ON k.id = o.kiosk_id
        WHERE o.booth_id <> k.booth_id` },
    { check: 5, name: "주문항목과 주문의 부스 불일치", isolation: true, q: sql`
        SELECT oi.id FROM order_item oi JOIN "order" o ON o.id = oi.order_id
        WHERE oi.booth_id <> o.booth_id` },
    { check: 6, name: "파기 기한이 지난 전화번호", isolation: false, q: sql`
        SELECT o.id FROM "order" o
        JOIN business_day d ON d.booth_id = o.booth_id AND d.service_date = o.service_date
        WHERE o.phone_enc IS NOT NULL
          AND COALESCE(d.phone_purge_at, o.created_at + interval '7 days') < now()` },
    { check: 7, name: "열린 영업일이 2개 이상인 부스", isolation: false, q: sql`
        SELECT booth_id FROM business_day WHERE closed_at IS NULL
        GROUP BY 1 HAVING count(*) > 1` },
  ];

  const violations: IntegrityViolation[] = [];
  for (const { check, name, isolation, q } of queries) {
    const rows = await tx.execute(q);
    const count = (rows as unknown as unknown[]).length;
    if (count > 0) violations.push({ check, name, count, isolation });
  }
  return violations;
}
