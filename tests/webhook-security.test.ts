import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyGrobleWebhook, WEBHOOK_CLOCK_SKEW_MS } from "@/lib/billing/webhook-security";

const raw = '{"type":"payment.completed"}';
const signature = (secret: string) => createHmac("sha256", secret).update(raw).digest("hex");

describe("Groble 웹훅 검증", () => {
  it("현재 시크릿과 현재 시각의 서명을 허용한다", () => {
    expect(verifyGrobleWebhook({ raw, signatures: [`sha256=${signature("current")}`], secrets: ["current"], timestamp: "2001-09-09T01:46:40.000Z", now: 1_000_000_000_000 })).toBe(true);
  });

  it("로테이션 중 이전 시크릿과 이전 서명 헤더도 허용한다", () => {
    expect(verifyGrobleWebhook({ raw, signatures: [null, signature("previous")], secrets: ["current", "previous"], timestamp: "1000000000", now: 1_000_000_000_000 })).toBe(true);
  });

  it("5분을 넘긴 재전송, 누락 시각, 잘못된 서명을 거부한다", () => {
    expect(verifyGrobleWebhook({ raw, signatures: [signature("s")], secrets: ["s"], timestamp: String(1_000_000_000_000 - WEBHOOK_CLOCK_SKEW_MS - 1), now: 1_000_000_000_000 })).toBe(false);
    expect(verifyGrobleWebhook({ raw, signatures: [signature("s")], secrets: ["s"], timestamp: null, now: 1_000_000_000_000 })).toBe(false);
    expect(verifyGrobleWebhook({ raw, signatures: ["bad"], secrets: ["s"], timestamp: "1000000000", now: 1_000_000_000_000 })).toBe(false);
  });
});
