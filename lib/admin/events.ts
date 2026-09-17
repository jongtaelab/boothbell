import "server-only";

import { sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/tx";
import {
  actorTypeLabel,
  auditActionLabel,
  checkoutStatusLabel,
  deliveryStatusLabel,
  emailTemplateLabel,
  jobLabel,
  planLabel,
  transactionKindLabel,
} from "./labels";

export type AdminEventSeverity = "normal" | "attention" | "critical";
export type AdminEventSource = "audit" | "order" | "payment" | "message" | "webhook" | "job" | "alert";

export type AdminEvent = {
  id: string;
  source: AdminEventSource;
  severity: AdminEventSeverity;
  title: string;
  summary: string;
  status: string;
  occurredAt: Date;
  boothId: string | null;
  boothName: string | null;
  technicalCode: string;
};

type BaseRow = { id: string; booth_id: string | null; booth_name: string | null };

function severityForStatus(status: string): AdminEventSeverity {
  if (["failed", "conflict", "critical", "high", "invalid_signature"].includes(status)) return "critical";
  if (["pending", "opened", "created", "running", "unprocessed", "normal"].includes(status)) return "attention";
  return "normal";
}

function eventDate(value: unknown): Date {
  if (value instanceof Date) return value;
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) throw new Error("운영 이벤트 시각을 해석할 수 없습니다.");
  return parsed;
}

/**
 * 운영 원장은 그대로 두고 읽을 때만 하나의 사건 언어로 합친다.
 * payload·연락처·계좌·이메일·provider 원문은 이 응답에 포함하지 않는다.
 */
export async function listAdminEvents(tx: Tx, limit = 150): Promise<AdminEvent[]> {
  const [audits, checkouts, transactions, sms, mails, webhooks, jobs, alerts] = await Promise.all([
    tx.execute(sql`
      SELECT a.id, a.booth_id, b.name AS booth_name, a.actor_type, a.action, a.created_at
      FROM audit_log a LEFT JOIN booth b ON b.id = a.booth_id
      WHERE a.action <> 'superadmin.read'
      ORDER BY a.created_at DESC LIMIT 80
    `) as unknown as (BaseRow & { actor_type: string; action: string; created_at: Date })[],
    tx.execute(sql`
      SELECT c.id, c.booth_id, b.name AS booth_name, c.status, c.plan_key, c.created_at
      FROM billing_checkout c JOIN booth b ON b.id = c.booth_id
      ORDER BY c.created_at DESC LIMIT 80
    `) as unknown as (BaseRow & { status: string; plan_key: string; created_at: Date })[],
    tx.execute(sql`
      SELECT t.id, t.booth_id, b.name AS booth_name, t.kind, t.amount, t.currency, t.occurred_at
      FROM billing_transaction t JOIN booth b ON b.id = t.booth_id
      ORDER BY t.occurred_at DESC LIMIT 80
    `) as unknown as (BaseRow & { kind: string; amount: number; currency: string; occurred_at: Date })[],
    tx.execute(sql`
      SELECT n.id, n.booth_id, b.name AS booth_name, n.status, n.attempts, n.last_error_code,
             n.created_at, o.queue_number
      FROM notification_outbox n
      JOIN booth b ON b.id = n.booth_id
      JOIN "order" o ON o.id = n.order_id
      ORDER BY n.created_at DESC LIMIT 80
    `) as unknown as (BaseRow & {
      status: string;
      attempts: number;
      last_error_code: string | null;
      created_at: Date;
      queue_number: number;
    })[],
    tx.execute(sql`
      SELECT e.id, e.booth_id, b.name AS booth_name, e.status, e.template, e.attempts,
             e.last_error_code, e.created_at
      FROM email_outbox e LEFT JOIN booth b ON b.id = e.booth_id
      ORDER BY e.created_at DESC LIMIT 80
    `) as unknown as (BaseRow & {
      status: string;
      template: string;
      attempts: number;
      last_error_code: string | null;
      created_at: Date;
    })[],
    tx.execute(sql`
      SELECT id, signature_ok, processed_at, error_code, attempts, event_type, received_at
      FROM webhook_event ORDER BY received_at DESC LIMIT 80
    `) as unknown as {
      id: string;
      signature_ok: boolean;
      processed_at: Date | null;
      error_code: string | null;
      attempts: number;
      event_type: string;
      received_at: Date;
    }[],
    tx.execute(sql`
      SELECT id, job, status, processed, error_code, started_at
      FROM ops_job_run ORDER BY started_at DESC LIMIT 80
    `) as unknown as {
      id: string;
      job: string;
      status: string;
      processed: number;
      error_code: string | null;
      started_at: Date;
    }[],
    tx.execute(sql`
      SELECT id, severity, code, job, count, suppressed, delivered_at, delivery_error, created_at
      FROM ops_alert ORDER BY created_at DESC LIMIT 80
    `) as unknown as {
      id: string;
      severity: string;
      code: string;
      job: string;
      count: number;
      suppressed: boolean;
      delivered_at: Date | null;
      delivery_error: string | null;
      created_at: Date;
    }[],
  ]);

  const events: AdminEvent[] = [];
  for (const row of audits)
    events.push({
      id: `audit:${row.id}`,
      source: row.action.startsWith("order.") ? "order" : "audit",
      severity: row.action.endsWith("failed") ? "attention" : "normal",
      title: auditActionLabel(row.action),
      summary: `기록 주체: ${actorTypeLabel(row.actor_type)}`,
      status: "기록됨",
      occurredAt: row.created_at,
      boothId: row.booth_id,
      boothName: row.booth_name,
      technicalCode: row.action,
    });
  for (const row of checkouts)
    events.push({
      id: `checkout:${row.id}`,
      source: "payment",
      severity: severityForStatus(row.status),
      title: checkoutStatusLabel(row.status),
      summary: `${planLabel(row.plan_key)} 결제 시도`,
      status: checkoutStatusLabel(row.status),
      occurredAt: row.created_at,
      boothId: row.booth_id,
      boothName: row.booth_name,
      technicalCode: `checkout.${row.status}`,
    });
  for (const row of transactions)
    events.push({
      id: `transaction:${row.id}`,
      source: "payment",
      severity: "normal",
      title: `${transactionKindLabel(row.kind)} 거래 기록`,
      summary: `${Number(row.amount).toLocaleString("ko-KR")} ${row.currency}`,
      status: "원장 기록",
      occurredAt: row.occurred_at,
      boothId: row.booth_id,
      boothName: row.booth_name,
      technicalCode: `transaction.${row.kind}`,
    });
  for (const row of sms)
    events.push({
      id: `sms:${row.id}`,
      source: "message",
      severity: severityForStatus(row.status),
      title: `주문 ${row.queue_number}번 문자 ${deliveryStatusLabel(row.status)}`,
      summary: `시도 ${row.attempts}회${row.last_error_code ? ` · 오류 ${row.last_error_code}` : ""}`,
      status: deliveryStatusLabel(row.status),
      occurredAt: row.created_at,
      boothId: row.booth_id,
      boothName: row.booth_name,
      technicalCode: `sms.${row.status}`,
    });
  for (const row of mails)
    events.push({
      id: `mail:${row.id}`,
      source: "message",
      severity: severityForStatus(row.status),
      title: `이메일 ${deliveryStatusLabel(row.status)}`,
      summary: `${emailTemplateLabel(row.template)} · 시도 ${row.attempts}회${row.last_error_code ? ` · 오류 ${row.last_error_code}` : ""}`,
      status: deliveryStatusLabel(row.status),
      occurredAt: row.created_at,
      boothId: row.booth_id,
      boothName: row.booth_name,
      technicalCode: `email.${row.status}`,
    });
  for (const row of webhooks) {
    const state = !row.signature_ok ? "invalid_signature" : row.processed_at ? "processed" : "unprocessed";
    events.push({
      id: `webhook:${row.id}`,
      source: "webhook",
      severity: severityForStatus(state),
      title: !row.signature_ok ? "서명 검증 실패" : row.processed_at ? "결제 웹훅 처리 완료" : "결제 웹훅 처리 대기",
      summary: `${row.event_type} · 시도 ${row.attempts}회${row.error_code ? ` · 오류 ${row.error_code}` : ""}`,
      status: !row.signature_ok ? "차단됨" : row.processed_at ? "처리 완료" : "처리 대기",
      occurredAt: row.received_at,
      boothId: null,
      boothName: null,
      technicalCode: `webhook.${state}`,
    });
  }
  for (const row of jobs)
    events.push({
      id: `job:${row.id}`,
      source: "job",
      severity: severityForStatus(row.status),
      title: `${jobLabel(row.job)} ${row.status === "succeeded" ? "완료" : row.status === "failed" ? "실패" : "실행 중"}`,
      summary: `처리 ${row.processed}건${row.error_code ? ` · 오류 ${row.error_code}` : ""}`,
      status: row.status === "succeeded" ? "완료" : row.status === "failed" ? "실패" : "실행 중",
      occurredAt: row.started_at,
      boothId: null,
      boothName: null,
      technicalCode: `job.${row.job}.${row.status}`,
    });
  for (const row of alerts)
    events.push({
      id: `alert:${row.id}`,
      source: "alert",
      severity: row.severity === "critical" || row.severity === "high" ? "critical" : "attention",
      title: `${jobLabel(row.job)} 경보`,
      summary: `${row.count}건 · ${row.suppressed ? "중복 알림 억제" : row.delivered_at ? "알림 전달" : "알림 미전달"}${row.delivery_error ? ` · 전달 오류 ${row.delivery_error}` : ""}`,
      status: row.severity === "critical" ? "긴급" : row.severity === "high" ? "높음" : "확인 필요",
      occurredAt: row.created_at,
      boothId: null,
      boothName: null,
      technicalCode: `alert.${row.code}`,
    });

  return events
    .map((event) => ({ ...event, occurredAt: eventDate(event.occurredAt) }))
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .slice(0, limit);
}
