/**
 * 그로블 웹훅 수신 — 라우트 계약 (4단계 · 2026-09-16).
 *
 * 그로블의 재시도 규칙(03-pricing §5.5)에 맞는 응답을 주는지, 그리고 **저장된 행에
 * 구매자 개인정보가 없는지**를 실 DB 로 확인한다. 이용권은 여기서 켜지지 않는다.
 *
 * ⚠️ DATABASE_URL 이 없으면 저장 검사는 건너뛴다. 건너뛴 것은 통과가 아니다.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { grobleSignature } from "@/lib/billing/groble-signature";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();
const HAS_DB = hasRealDatabase();

const SECRET = "whsec_route_current_0123456789";
const PREVIOUS = "whsec_route_previous_9876543210";
const NOW = Date.parse("2026-04-21T12:00:00+09:00");
const TS = String(Math.floor(NOW / 1000));

const body = (name: string) => readFileSync(resolve("tests/fixtures/groble", `${name}.json`), "utf8");

function request(raw: string, options: {
  secret?: string;
  timestamp?: string;
  signature?: string;
  idempotencyKey?: string;
  contentLength?: string;
} = {}): Request {
  const timestamp = options.timestamp ?? TS;
  const headers = new Headers({
    "content-type": "application/json",
    "x-groble-timestamp": timestamp,
    "x-groble-signature": options.signature ?? grobleSignature(options.secret ?? SECRET, timestamp, raw),
  });
  if (options.idempotencyKey) headers.set("x-groble-idempotency-key", options.idempotencyKey);
  if (options.contentLength) headers.set("content-length", options.contentLength);
  return new Request("https://boothbell.example/api/webhooks/groble", { method: "POST", headers, body: raw });
}

async function receive(req: Request) {
  const { receiveGrobleWebhook } = await import("@/lib/billing/receive");
  return receiveGrobleWebhook(req, NOW);
}

describe("그로블 웹훅 수신 — 응답 규칙", () => {
  beforeEach(() => {
    process.env.GROBLE_WEBHOOK_SECRET = SECRET;
    process.env.GROBLE_WEBHOOK_SECRET_PREVIOUS = PREVIOUS;
  });

  it("시크릿이 없으면 503 — 검증 없이 받아들이지 않는다", async () => {
    process.env.GROBLE_WEBHOOK_SECRET = "";
    process.env.GROBLE_WEBHOOK_SECRET_PREVIOUS = "";
    const outcome = await receive(request(body("payment-completed")));
    expect(outcome.status).toBe(503);
  });

  it("서명·시각이 틀리면 401 (최종 실패 — 재시도할 이유가 없다)", async () => {
    expect((await receive(request(body("payment-completed"), { secret: "wrong-secret" }))).status).toBe(401);
    const stale = String(Math.floor((NOW - 10 * 60 * 1000) / 1000));
    expect((await receive(request(body("payment-completed"), { timestamp: stale }))).status).toBe(401);
    expect((await receive(request(body("payment-completed"), { signature: "deadbeef" }))).status).toBe(401);
  });

  it("본문이 바뀌면 401 — 서명은 원본 바이트로 검증한다", async () => {
    const raw = body("payment-completed");
    const signature = grobleSignature(SECRET, TS, raw);
    const tampered = raw.replace("19900", "100");
    expect((await receive(request(tampered, { signature }))).status).toBe(401);
  });

  it("회전 중인 이전 시크릿으로 서명해도 받는다", async () => {
    const outcome = await receive(request(body("payment-completed"), { secret: PREVIOUS }));
    expect(outcome.status).toBe(200);
  });

  it("256KB 를 넘으면 413 — 헤더만 크게 불러도 본문을 읽지 않는다", async () => {
    const outcome = await receive(request(body("payment-completed"), { contentLength: String(300 * 1024) }));
    expect(outcome.status).toBe(413);
  });

  it("JSON 이 깨졌거나 필수 필드가 없으면 400", async () => {
    expect((await receive(request("{"))).status).toBe(400);
    const missing = JSON.stringify({ id: "evt", type: "payment.completed" });
    expect((await receive(request(missing))).status).toBe(400);
  });

  it("알 수 없는 이벤트도 형식만 맞으면 200 으로 받아 둔다 (상태는 처리기가 판단한다)", async () => {
    const other = JSON.parse(body("payment-completed")) as { id: string; type: string };
    other.id = `evt_other_${Date.now()}`;
    other.type = "subscription_payment.completed";
    const outcome = await receive(request(JSON.stringify(other)));
    expect(outcome.status).toBe(200);
  });
});

describe.skipIf(!HAS_DB)("그로블 웹훅 수신 — 저장 (실 DB)", () => {
  async function cleanup(): Promise<void> {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem(async (tx) => {
      await tx.execute(sql`DELETE FROM webhook_event WHERE event_id LIKE 'evt_test_%' OR event_id LIKE 'evt_route_%'`);
    });
  }

  beforeEach(async () => {
    process.env.GROBLE_WEBHOOK_SECRET = SECRET;
    process.env.GROBLE_WEBHOOK_SECRET_PREVIOUS = PREVIOUS;
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  async function storedRow(eventId: string) {
    const { withSystem } = await import("@/lib/db/tx");
    const rows = (await withSystem((tx) =>
      tx.execute(sql`
        SELECT event_id, event_type, event_version, occurred_at, idempotency_key,
               body_sha256, body_bytes, signature_ok, processed_at, payload::text AS payload_text
        FROM webhook_event WHERE event_id = ${eventId}
      `),
    )) as unknown as {
      event_id: string; event_type: string; event_version: string | null; occurred_at: Date | null;
      idempotency_key: string | null; body_sha256: string | null; body_bytes: number | null;
      signature_ok: boolean; processed_at: Date | null; payload_text: string;
    }[];
    return rows[0];
  }

  it("검증을 통과하면 정제된 최소 정보만 저장하고 200 을 준다", async () => {
    const outcome = await receive(request(body("payment-completed"), { idempotencyKey: "idem-route-1" }));
    expect(outcome).toEqual({ status: 200, body: { ok: true, duplicate: false } });

    const row = await storedRow("evt_test_a1b2c3d4e5f60718293a4b5c");
    expect(row?.event_type).toBe("payment.completed");
    expect(row?.event_version).toBe("2026-04-30");
    expect(row?.idempotency_key).toBe("idem-route-1");
    expect(row?.signature_ok).toBe(true);
    expect(row?.processed_at, "수신 단계에서 처리된 것으로 표시하면 안 된다").toBeNull();
    expect(row?.body_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.body_bytes).toBeGreaterThan(0);
  });

  it("★ 저장된 행에 구매자 개인정보가 없다 — 원본 payload 를 남기지 않는다", async () => {
    await receive(request(body("payment-completed")));
    const row = await storedRow("evt_test_a1b2c3d4e5f60718293a4b5c");
    const text = row?.payload_text ?? "";
    for (const value of ["test@buyer.example", "01000000000", "테스트 구매자", "1234-****-****-5678", "테스트 주점", "인스타그램 광고"]) {
      expect(text.includes(value), `저장된 payload 에 ${value} 가 남아 있습니다`).toBe(false);
    }
    expect(text).toContain("merchantUid");
    expect(text).toContain("bb_9TQ3n-Xk2pL0aZs7vRuYbG");
  });

  it("같은 이벤트가 다시 와도 한 줄만 남고 200 duplicate 로 답한다", async () => {
    const first = await receive(request(body("payment-completed"), { idempotencyKey: "idem-route-dup" }));
    const second = await receive(request(body("payment-completed"), { idempotencyKey: "idem-route-dup" }));
    expect(first).toEqual({ status: 200, body: { ok: true, duplicate: false } });
    expect(second).toEqual({ status: 200, body: { ok: true, duplicate: true } });

    const { withSystem } = await import("@/lib/db/tx");
    const rows = (await withSystem((tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM webhook_event WHERE event_id = 'evt_test_a1b2c3d4e5f60718293a4b5c'`),
    )) as unknown as { c: number }[];
    expect(rows[0]?.c).toBe(1);
  });

  it("이벤트 id 는 다르지만 멱등키가 같으면 중복으로 본다", async () => {
    const first = JSON.parse(body("payment-completed")) as { id: string };
    first.id = "evt_route_idem_a";
    const second = JSON.parse(body("payment-completed")) as { id: string };
    second.id = "evt_route_idem_b";
    expect((await receive(request(JSON.stringify(first), { idempotencyKey: "idem-route-same" }))).body)
      .toEqual({ ok: true, duplicate: false });
    expect((await receive(request(JSON.stringify(second), { idempotencyKey: "idem-route-same" }))).body)
      .toEqual({ ok: true, duplicate: true });
    expect(await storedRow("evt_route_idem_b")).toBeUndefined();
  });

  it("취소 요청·환불도 받아서 저장한다 (참조값이 없어도 merchantUid 로 잇는다)", async () => {
    await receive(request(body("payment-cancel-requested")));
    await receive(request(body("payment-refunded")));
    const cancelled = await storedRow("evt_test_b2c3d4e5f60718293a4b5c6d");
    const refunded = await storedRow("evt_test_c3d4e5f60718293a4b5c6d7e");
    expect(cancelled?.event_type).toBe("payment.cancel_requested");
    expect(refunded?.event_type).toBe("payment.refunded");
    // 참조값이 없는 대신 merchantUid 로 원 결제를 찾는다 (규칙 6)
    expect(refunded?.payload_text).toContain("test_merchant_0001");
    expect(refunded?.payload_text.includes("축제가 취소됐어요"), "환불 사유 문구가 저장됐습니다").toBe(false);
  });

  it("서명이 틀린 요청은 한 줄도 저장하지 않는다", async () => {
    await receive(request(body("payment-completed"), { secret: "wrong-secret" }));
    expect(await storedRow("evt_test_a1b2c3d4e5f60718293a4b5c")).toBeUndefined();
  });
});
