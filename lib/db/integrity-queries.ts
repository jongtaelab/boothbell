/**
 * 정합성 감시 7종 · 전화번호 파기 SQL — cron(lib/db/repo/system.ts)과 복구 검증 스크립트(scripts/restore-verify.ts)가
 * **같은 쿼리**를 쓰게 한 곳에 둔다. 복구 뒤 검사가 운영 감시와 달라지면 "복원본은 정상" 이라는 판정이 의미가 없다.
 *
 * ★ server-only 를 붙이지 않는다 — tsx 로 도는 스크립트가 import 한다. DB 연결·트랜잭션은 여기서 만들지 않는다.
 * 출처: docs/10-operations.md §2.2 · docs/11-legal-privacy.md §4.1
 */
import { sql, type SQL } from "drizzle-orm";

export type IntegrityQuery = { check: number; name: string; isolation: boolean; q: SQL };

export const INTEGRITY_QUERIES: IntegrityQuery[] = [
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
  // 8~11 : 결제 (0016 · 2026-09-16). 돈과 접근권이 어긋난 상태를 찾는다.
  { check: 8, name: "결제 완료인데 이용권이 없는 부스", isolation: false, q: sql`
      SELECT c.id FROM billing_checkout c
      WHERE c.status = 'completed' AND c.merchant_uid IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM subscription s
          WHERE s.booth_id = c.booth_id AND s.provider_ref = c.merchant_uid)` },
  { check: 9, name: "환불됐는데 이용권이 살아 있는 부스", isolation: false, q: sql`
      SELECT c.id FROM billing_checkout c
      JOIN subscription s ON s.booth_id = c.booth_id AND s.provider_ref = c.merchant_uid
      WHERE c.status = 'refunded' AND s.status = 'active' AND s.period_end > now()` },
  { check: 10, name: "30분 넘게 확인 중인 결제", isolation: false, q: sql`
      SELECT id FROM billing_checkout
      WHERE status IN ('created', 'opened') AND created_at < now() - interval '30 minutes'
        AND expires_at > now() - interval '1 day'` },
  { check: 11, name: "처리되지 않은 채 6시간 넘긴 결제 웹훅", isolation: false, q: sql`
      SELECT id FROM webhook_event
      WHERE processed_at IS NULL AND signature_ok = true
        AND received_at < now() - interval '6 hours'` },
];

/**
 * 기한이 지난 손님 전화번호를 지운다 — 마감 영업일은 phone_purge_at, 미마감은 주문 +7일.
 * ★ 두 경우를 모두 지워야 한다. 미마감을 빼먹으면 번호가 영원히 남는다.
 */
export const PURGE_EXPIRED_PHONES: SQL = sql`
  UPDATE "order" o
     SET phone_enc = NULL, notify_consent = false
    FROM business_day d
   WHERE d.booth_id = o.booth_id
     AND d.service_date = o.service_date
     AND o.phone_enc IS NOT NULL
     AND COALESCE(d.phone_purge_at, o.created_at + interval '7 days') < now()
  RETURNING o.id`;
