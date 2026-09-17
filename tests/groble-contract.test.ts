/**
 * 그로블 웹훅 **계약 테스트** — 1단계.
 *
 * 공식 가이드의 페이로드(tests/fixtures/groble/*.json)를 정본으로 두고
 *   ① 서명이 공식식과 같은가
 *   ② 페이로드 검증이 필요한 것만 통과시키는가
 *   ③ 저장 대상에 구매자 개인정보가 한 글자도 남지 않는가
 * 를 고정한다. DB·네트워크·실제 결제는 건드리지 않는다.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseGrobleEvent,
  isSupportedEventType,
  isValidSellerReference,
  SUPPORTED_EVENT_TYPES,
} from "@/lib/billing/groble-schema";
import {
  grobleSignature,
  verifyGrobleSignature,
  WEBHOOK_CLOCK_SKEW_MS,
} from "@/lib/billing/groble-signature";
import { FORBIDDEN_KEYS, sanitizeGrobleEvent } from "@/lib/billing/sanitize-event";

const FIXTURES = ["payment-completed", "payment-cancel-requested", "payment-refunded"] as const;

const raw = (name: (typeof FIXTURES)[number]) =>
  readFileSync(resolve("tests/fixtures/groble", `${name}.json`), "utf8");

const SECRET = "whsec_test_current_0123456789";
const PREVIOUS = "whsec_test_previous_9876543210";
const NOW = Date.parse("2026-04-21T12:00:00+09:00");
const TS = String(Math.floor(NOW / 1000));

describe("그로블 웹훅 계약 — 공식 페이로드", () => {
  it("일반결제 3종 fixture 가 전부 검증을 통과하고 지원 이벤트로 인식된다", () => {
    for (const name of FIXTURES) {
      const parsed = parseGrobleEvent(raw(name));
      expect(parsed.ok, name).toBe(true);
      if (!parsed.ok) continue;
      expect(isSupportedEventType(parsed.event.type), name).toBe(true);
      expect(parsed.event.version).toBe("2026-04-30");
      expect(parsed.event.data.object.merchantUid).toBe("test_merchant_0001");
    }
    expect([...SUPPORTED_EVENT_TYPES]).toEqual([
      "payment.completed",
      "payment.cancel_requested",
      "payment.refunded",
    ]);
  });

  it("정기결제 이벤트는 지원 목록에 없다 — 자동 반영하지 않는다", () => {
    expect(isSupportedEventType("subscription_payment.completed")).toBe(false);
    expect(isSupportedEventType("subscription.terminated")).toBe(false);
  });

  it("완료에는 sellerReference 가 있고 취소·환불에는 없다 (merchantUid 로 원 결제를 찾아야 한다)", () => {
    const completed = parseGrobleEvent(raw("payment-completed"));
    const refunded = parseGrobleEvent(raw("payment-refunded"));
    expect(completed.ok && refunded.ok).toBe(true);
    if (!completed.ok || !refunded.ok) return;
    expect(completed.event.data.object.sellerReference).toBeTruthy();
    expect(refunded.event.data.object.sellerReference).toBeUndefined();
    expect(refunded.event.data.object.merchantUid).toBe(completed.event.data.object.merchantUid);
  });

  it("깨진 JSON·필수 필드 누락·형식 오류는 사유만 돌려주고 내용을 담지 않는다", () => {
    expect(parseGrobleEvent("{").ok).toBe(false);
    expect(parseGrobleEvent("{")).toEqual({ ok: false, code: "invalid_json" });

    const base = JSON.parse(raw("payment-completed")) as Record<string, unknown>;
    const without = (mutate: (value: Record<string, never>) => void) => {
      const copy = JSON.parse(JSON.stringify(base)) as Record<string, never>;
      mutate(copy);
      return parseGrobleEvent(JSON.stringify(copy));
    };
    expect(without((v) => delete v.id).ok).toBe(false);
    expect(without((v) => delete v.type).ok).toBe(false);
    expect(without((v) => delete v.version).ok).toBe(false);
    expect(without((v) => delete v.occurredAt).ok).toBe(false);
    expect(without((v) => delete v.data).ok).toBe(false);
    expect(without((v) => { (v as Record<string, unknown>).occurredAt = "언젠가"; }).ok).toBe(false);
    expect(
      without((v) => {
        delete (v.data as unknown as { object: { merchantUid?: string } }).object.merchantUid;
      }).ok,
    ).toBe(false);
    expect(
      without((v) => {
        (v.data as unknown as { object: { pricing: { finalAmount: unknown } } }).object.pricing.finalAmount = "19900";
      }).ok,
    ).toBe(false);
  });

  it("참조값은 base64url 계열 1~128자만 받는다", () => {
    expect(isValidSellerReference("bb_9TQ3n-Xk2pL0aZs7vRuYbG")).toBe(true);
    expect(isValidSellerReference("a".repeat(128))).toBe(true);
    expect(isValidSellerReference("a".repeat(129))).toBe(false);
    expect(isValidSellerReference("has space")).toBe(false);
    expect(isValidSellerReference("plus+slash/")).toBe(false);
    expect(isValidSellerReference("")).toBe(false);
    expect(isValidSellerReference(undefined)).toBe(false);
  });
});

describe("그로블 웹훅 계약 — 서명", () => {
  const body = raw("payment-completed");
  const sign = (secret: string, timestamp = TS, payload = body) =>
    grobleSignature(secret, timestamp, payload);

  it("서명 대상은 `{timestamp}.{raw_body}` 다 — body 만 넣은 값은 통과하지 못한다", () => {
    const bodyOnly = grobleSignature(SECRET, "", body).toString();
    expect(
      verifyGrobleSignature({
        raw: body,
        timestamp: TS,
        signatures: [sign(SECRET)],
        secrets: [SECRET],
        now: NOW,
      }),
    ).toEqual({ ok: true });
    expect(
      verifyGrobleSignature({
        raw: body,
        timestamp: TS,
        signatures: [bodyOnly],
        secrets: [SECRET],
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "mismatch" });
  });

  it("body 를 한 글자라도 고치면 거절한다", () => {
    const tampered = body.replace("19900", "100");
    expect(
      verifyGrobleSignature({
        raw: tampered,
        timestamp: TS,
        signatures: [sign(SECRET)],
        secrets: [SECRET],
        now: NOW,
      }).ok,
    ).toBe(false);
  });

  it("현재·이전 시크릿과 두 서명 헤더의 어떤 조합이든 하나만 맞으면 통과한다 (24시간 회전)", () => {
    expect(
      verifyGrobleSignature({
        raw: body,
        timestamp: TS,
        signatures: [null, sign(PREVIOUS)],
        secrets: [SECRET, PREVIOUS],
        now: NOW,
      }),
    ).toEqual({ ok: true });
    expect(
      verifyGrobleSignature({
        raw: body,
        timestamp: TS,
        signatures: [sign(PREVIOUS), null],
        secrets: [SECRET, PREVIOUS],
        now: NOW,
      }),
    ).toEqual({ ok: true });
    expect(
      verifyGrobleSignature({
        raw: body,
        timestamp: TS,
        signatures: [sign(PREVIOUS)],
        secrets: [SECRET],
        now: NOW,
      }).ok,
    ).toBe(false);
  });

  it("sha256= 접두어와 공백은 허용하되 대소문자만 다른 값은 거절한다", () => {
    const value = sign(SECRET);
    expect(
      verifyGrobleSignature({
        raw: body, timestamp: TS, signatures: [` sha256=${value} `], secrets: [SECRET], now: NOW,
      }),
    ).toEqual({ ok: true });
    expect(
      verifyGrobleSignature({
        raw: body, timestamp: TS, signatures: [value.toUpperCase()], secrets: [SECRET], now: NOW,
      }).ok,
    ).toBe(false);
  });

  it("timestamp 는 ±5분 안에서만 유효하고, 초·밀리초·ISO 형식을 모두 받는다", () => {
    const within = (offsetMs: number, timestamp = String(Math.floor((NOW + offsetMs) / 1000))) =>
      verifyGrobleSignature({
        raw: body,
        timestamp,
        signatures: [sign(SECRET, timestamp)],
        secrets: [SECRET],
        now: NOW,
      });
    expect(within(WEBHOOK_CLOCK_SKEW_MS - 1000).ok).toBe(true);
    expect(within(-(WEBHOOK_CLOCK_SKEW_MS - 1000)).ok).toBe(true);
    expect(within(WEBHOOK_CLOCK_SKEW_MS + 60_000)).toEqual({ ok: false, reason: "stale_timestamp" });

    const millis = String(NOW);
    expect(
      verifyGrobleSignature({
        raw: body, timestamp: millis, signatures: [sign(SECRET, millis)], secrets: [SECRET], now: NOW,
      }).ok,
    ).toBe(true);
    const iso = new Date(NOW).toISOString();
    expect(
      verifyGrobleSignature({
        raw: body, timestamp: iso, signatures: [sign(SECRET, iso)], secrets: [SECRET], now: NOW,
      }).ok,
    ).toBe(true);
  });

  it("시크릿·서명·timestamp 가 없으면 각각의 사유로 거절한다 (열어두지 않는다)", () => {
    expect(
      verifyGrobleSignature({ raw: body, timestamp: TS, signatures: [sign(SECRET)], secrets: [undefined, " "], now: NOW }),
    ).toEqual({ ok: false, reason: "no_secret" });
    expect(
      verifyGrobleSignature({ raw: body, timestamp: null, signatures: [sign(SECRET)], secrets: [SECRET], now: NOW }),
    ).toEqual({ ok: false, reason: "bad_timestamp" });
    expect(
      verifyGrobleSignature({ raw: body, timestamp: "어제", signatures: [sign(SECRET)], secrets: [SECRET], now: NOW }),
    ).toEqual({ ok: false, reason: "bad_timestamp" });
    expect(
      verifyGrobleSignature({ raw: body, timestamp: TS, signatures: [null, ""], secrets: [SECRET], now: NOW }),
    ).toEqual({ ok: false, reason: "no_signature" });
  });
});

describe("그로블 웹훅 계약 — 개인정보 정제", () => {
  it("저장 대상에는 구매자 정보·설문·결제수단·배송지가 남지 않는다", () => {
    for (const name of FIXTURES) {
      const parsed = parseGrobleEvent(raw(name));
      expect(parsed.ok, name).toBe(true);
      if (!parsed.ok) continue;
      const serialized = JSON.stringify(sanitizeGrobleEvent(parsed.event));
      for (const key of FORBIDDEN_KEYS) {
        expect(serialized.includes(key), `${name}: ${key}`).toBe(false);
      }
      for (const value of ["test@buyer.example", "01000000000", "테스트 구매자", "1234-****-****-5678", "테스트 주점"]) {
        expect(serialized.includes(value), `${name}: ${value}`).toBe(false);
      }
    }
  });

  it("이용권 반영에 필요한 값만 남는다", () => {
    const completed = parseGrobleEvent(raw("payment-completed"));
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(sanitizeGrobleEvent(completed.event)).toEqual({
      eventId: "evt_test_a1b2c3d4e5f60718293a4b5c",
      type: "payment.completed",
      version: "2026-04-30",
      occurredAt: "2026-04-20T05:22:11.000Z",
      merchantUid: "test_merchant_0001",
      sellerReference: "bb_9TQ3n-Xk2pL0aZs7vRuYbG",
      contentId: "test_content_0001",
      options: [{ optionId: "test_option_0001", quantity: 1 }],
      currency: "KRW",
      finalAmount: 19900,
      originalAmount: 19900,
      couponDiscountAmount: 0,
      optionDiscountAmount: 0,
      refund: null,
      cancelRequested: false,
    });
  });

  it("기존 공식 fixture에 쿠폰 금액을 적용한 계약 모형을 정제한다", () => {
    const coupon = JSON.parse(raw("payment-completed")) as {
      data: { object: { pricing: { originalAmount: number; couponDiscountAmount: number; optionDiscountAmount: number; finalAmount: number } } };
    };
    coupon.data.object.pricing.couponDiscountAmount = 5970;
    coupon.data.object.pricing.finalAmount = 13930;
    const parsed = parseGrobleEvent(JSON.stringify(coupon));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(sanitizeGrobleEvent(parsed.event)).toMatchObject({
      originalAmount: 19900,
      couponDiscountAmount: 5970,
      optionDiscountAmount: 0,
      finalAmount: 13930,
    });
  });

  it("환불·취소 이벤트는 금액과 상태만 남기고 사유 문구는 버린다", () => {
    const refunded = parseGrobleEvent(raw("payment-refunded"));
    const cancelled = parseGrobleEvent(raw("payment-cancel-requested"));
    expect(refunded.ok && cancelled.ok).toBe(true);
    if (!refunded.ok || !cancelled.ok) return;
    expect(sanitizeGrobleEvent(refunded.event).refund).toEqual({
      amount: 19900,
      currency: "KRW",
      partialRefund: false,
    });
    expect(sanitizeGrobleEvent(cancelled.event).cancelRequested).toBe(true);
    expect(sanitizeGrobleEvent(cancelled.event).refund).toBeNull();
    expect(JSON.stringify(sanitizeGrobleEvent(refunded.event))).not.toContain("축제가 취소됐어요");
  });

  it("형식이 틀린 참조값은 저장하지 않는다 — 결제는 됐지만 연결은 우리가 다시 판단한다", () => {
    const base = JSON.parse(raw("payment-completed")) as {
      data: { object: { sellerReference: string } };
    };
    base.data.object.sellerReference = "잘못된 참조값";
    const parsed = parseGrobleEvent(JSON.stringify(base));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(sanitizeGrobleEvent(parsed.event).sellerReference).toBeNull();
  });
});
