import "server-only";

/**
 * 운영 경보 — 심각도별 전달과 중복 억제.
 *
 * 계약 (02_설계.md §3.4): severity · code · job · count · occurredAt · runId **만** 싣는다.
 * 전화번호 · 이메일 · 계좌 · 토큰 · 웹훅 원문 · 오류 메시지는 어떤 경우에도 넣지 않는다.
 *
 * 전달 채널 (결정 O2 — 실제 수신 채널·담당자는 사용자가 정한다)
 *   OPS_ALERT_WEBHOOK_URL (https) 이 있으면 JSON POST — Slack·Discord 류 incoming webhook 에 그대로 쓸 수 있게 `text` 를 함께 보낸다.
 *   없으면 구조화 로그(console.error)만 남기고 ops_alert.delivery_error = NO_CHANNEL.
 *   전달이 실패해도 원래 잡 결과는 바뀌지 않는다. 실패 코드는 ops_alert 에 남는다.
 * ★ 실제 문자(SMS) 발송은 여기서 하지 않는다 — 비용이 들고 승인 없이 실행하지 않는다 (CLAUDE.md).
 */
import { sql } from "drizzle-orm";
import type { OpsJobName } from "./jobs";
import { opsSystem } from "./system";

export type AlertSeverity = "critical" | "high" | "normal";

export type OpsAlert = {
  severity: AlertSeverity;
  code: string;
  job: OpsJobName;
  count: number;
  occurredAt: string;
  runId?: string | null;
};

/** 같은 잡·코드의 경보를 이 시간 안에는 다시 보내지 않는다 (기록은 suppressed 로 남긴다) */
export const SUPPRESS_MINUTES: Record<AlertSeverity, number> = { critical: 15, high: 60, normal: 24 * 60 };

const LABEL: Record<AlertSeverity, string> = { critical: "긴급", high: "높음", normal: "보통" };

/** 밖으로 나가는 모양 — 허용한 필드만 새로 만든다 (입력 객체를 그대로 펼치지 않는다) */
export function alertPayload(alert: OpsAlert) {
  const severity: AlertSeverity = alert.severity === "critical" || alert.severity === "high" ? alert.severity : "normal";
  const code = /^[A-Z][A-Z0-9_]{1,60}$/.test(alert.code) ? alert.code : "INVALID_CODE";
  const count = Math.max(0, Math.floor(Number(alert.count) || 0));
  const occurredAt = Number.isNaN(Date.parse(alert.occurredAt)) ? new Date().toISOString() : new Date(alert.occurredAt).toISOString();
  const runId = alert.runId && /^[0-9a-f-]{36}$/.test(alert.runId) ? alert.runId : null;
  return {
    severity, code, job: alert.job, count, occurredAt, runId,
    text: `[부스벨 ${LABEL[severity]}] ${alert.job} · ${code} · ${count}건 · ${occurredAt}`,
  };
}

export type DeliveryResult = { ok: true } | { ok: false; code: string };
export type AlertDeliver = (payload: ReturnType<typeof alertPayload>) => Promise<DeliveryResult>;

/** 기본 전달기 — 웹훅이 설정돼 있으면 POST, 아니면 NO_CHANNEL */
export const deliverAlert: AlertDeliver = async (payload) => {
  const url = process.env.OPS_ALERT_WEBHOOK_URL;
  if (!url) return { ok: false, code: "NO_CHANNEL" };
  if (!/^https:\/\//.test(url)) return { ok: false, code: "CHANNEL_NOT_HTTPS" };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    return response.ok ? { ok: true } : { ok: false, code: `WEBHOOK_HTTP_${response.status}` };
  } catch (error) {
    return { ok: false, code: error instanceof Error && error.name === "TimeoutError" ? "WEBHOOK_TIMEOUT" : "WEBHOOK_UNREACHABLE" };
  }
};

export type RaiseResult = { raised: number; delivered: number; suppressed: number; failed: number };

/** 경보를 원장에 남기고, 억제 시간이 지난 것만 전달한다 */
export async function raiseAlerts(alerts: OpsAlert[], deliver: AlertDeliver = deliverAlert): Promise<RaiseResult> {
  const result: RaiseResult = { raised: 0, delivered: 0, suppressed: 0, failed: 0 };
  for (const alert of alerts) {
    const payload = alertPayload(alert);
    const dedupeKey = `${payload.job}:${payload.code}`;
    const window = SUPPRESS_MINUTES[payload.severity];
    const { id, suppressed } = await opsSystem("alert", async (tx) => {
      // 같은 키의 동시 기록을 한 줄로 세운다
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`ops-alert:${dedupeKey}`}, 0))`);
      const recent = await tx.execute(sql`SELECT 1 FROM ops_alert
        WHERE dedupe_key = ${dedupeKey} AND suppressed = false AND created_at > now() - make_interval(mins => ${window}) LIMIT 1`);
      const isSuppressed = (recent as unknown as unknown[]).length > 0;
      const rows = await tx.execute(sql`INSERT INTO ops_alert (severity, code, job, count, run_id, dedupe_key, suppressed)
        VALUES (${payload.severity}, ${payload.code}, ${payload.job}, ${payload.count}, ${payload.runId}, ${dedupeKey}, ${isSuppressed}) RETURNING id`);
      return { id: (rows as unknown as { id: string }[])[0]!.id, suppressed: isSuppressed };
    });
    result.raised += 1;
    // 구조화 로그는 항상 남긴다 — 채널이 없거나 실패해도 로그 수집기에서 찾을 수 있게
    console.error(JSON.stringify({ opsAlert: { severity: payload.severity, code: payload.code, job: payload.job, count: payload.count, runId: payload.runId, suppressed } }));
    if (suppressed) {
      result.suppressed += 1;
      continue;
    }
    let delivery: DeliveryResult;
    try {
      delivery = await deliver(payload);
    } catch {
      delivery = { ok: false, code: "DELIVERY_EXCEPTION" };
    }
    await opsSystem("alert", (tx) => tx.execute(delivery.ok
      ? sql`UPDATE ops_alert SET delivered_at = clock_timestamp() WHERE id = ${id}`
      : sql`UPDATE ops_alert SET delivery_error = ${/^[A-Z][A-Z0-9_]{1,60}$/.test(delivery.code) ? delivery.code : "DELIVERY_FAILED"} WHERE id = ${id}`));
    if (delivery.ok) result.delivered += 1;
    else result.failed += 1;
  }
  return result;
}
