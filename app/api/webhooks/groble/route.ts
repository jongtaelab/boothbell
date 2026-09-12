/**
 * 그로블 결제 웹훅.
 *
 * docs/03-pricing.md §5.4 의 규칙 6개를 코드로 지킨다.
 *  1. 서명 검증을 **JSON 파싱 전 원본 body 로** — 파싱하면 바이트가 달라진다
 *  2. **리다이렉트 금지** — 3xx 는 재시도 없이 최종 실패. 트레일링 슬래시 주의
 *  3. **10초 안에 2xx** — 받아서 저장하고 즉시 200. 처리는 분리한다
 *  4. **멱등키로 중복 차단** — (provider, event_id) 유니크
 *  5. occurredAt 순서 판단 — 원본을 저장하므로 처리 단계에서 쓴다 (이번 범위 아님)
 *  6. merchantUid ↔ sellerReference 매핑 — 페이로드 원본을 그대로 저장한다
 *
 * ⚠️ 헤더 이름과 서명 형식은 **실연동 전에 그로블 문서로 확인해야 한다.**
 *    지금은 docs/03-pricing.md 에 적힌 대로 구현했고 미검증이다.
 *    검증 로직 자체(원본 bytes · 타이밍 안전 비교)는 헤더 이름과 무관하게 맞다.
 */
import { withSystem } from "@/lib/db/tx";
import { webhooks } from "@/lib/db/repo";
import { verifyGrobleWebhook, WEBHOOK_MAX_BYTES } from "@/lib/billing/webhook-security";

export const dynamic = "force-dynamic";

const SIGNATURE_HEADER = "x-groble-signature";
const PREVIOUS_SIGNATURE_HEADER = "x-groble-signature-previous";
const TIMESTAMP_HEADER = "x-groble-timestamp";
const IDEMPOTENCY_HEADER = "x-groble-idempotency-key";
const PROVIDER = "groble";

export async function POST(req: Request): Promise<Response> {
  const secrets = [process.env.GROBLE_WEBHOOK_SECRET, process.env.GROBLE_WEBHOOK_SECRET_PREVIOUS];
  if (!secrets.some(Boolean)) {
    // 200 을 주면 "검증 없이 받아들였다" 가 된다.
    // 503 은 재시도 대상이라 시크릿을 넣은 뒤 다시 들어온다. (03 §5.5)
    return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
  }

  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > WEBHOOK_MAX_BYTES) {
    return Response.json({ ok: false, error: "payload too large" }, { status: 413 });
  }
  // ★ 규칙 1 — 파싱하기 전에 원본을 읽는다
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > WEBHOOK_MAX_BYTES) {
    return Response.json({ ok: false, error: "payload too large" }, { status: 413 });
  }

  if (!verifyGrobleWebhook({
    raw,
    signatures: [req.headers.get(SIGNATURE_HEADER), req.headers.get(PREVIOUS_SIGNATURE_HEADER)],
    secrets,
    timestamp: req.headers.get(TIMESTAMP_HEADER),
  })) {
    // 401 은 최종 실패다. 서명이 틀린 요청은 우리 것이 아니므로 재시도할 이유가 없다.
    return Response.json({ ok: false, error: "invalid signature or timestamp" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const body = (payload ?? {}) as Record<string, unknown>;
  // ★ 규칙 4 — 멱등키. 헤더가 없으면 페이로드의 이벤트 식별자로 대체한다.
  const eventId =
    req.headers.get(IDEMPOTENCY_HEADER) ??
    (typeof body.eventId === "string" ? body.eventId : null) ??
    (typeof body.merchantUid === "string" ? body.merchantUid : null);
  if (!eventId || eventId.length > 200) {
    return Response.json({ ok: false, error: "missing event id" }, { status: 400 });
  }
  const eventType = typeof body.type === "string" ? body.type
    : typeof body.eventType === "string" ? body.eventType : "unknown";
  if (eventType.length > 100) return Response.json({ ok: false, error: "invalid event type" }, { status: 400 });

  try {
    // ★ 규칙 3 — 저장까지만. 구독 반영은 별건이다.
    const stored = await withSystem((tx) =>
      webhooks.record(tx, { provider: PROVIDER, eventId, eventType, payload, signatureOk: true }),
    );
    return Response.json({ ok: true, duplicate: !stored }, { status: 200 });
  } catch {
    // 500 은 재시도 대상이다. 저장에 실패했으면 다시 받는 게 맞다.
    return Response.json({ ok: false, error: "storage failed" }, { status: 500 });
  }
}
