import { describe, expect, it } from "vitest";
import { assertSafeAuditPayload, safeAuditReason } from "@/lib/audit";

describe("감사 payload 경계", () => {
  it("운영에 필요한 비민감 변경값은 허용한다", () => {
    expect(() => assertSafeAuditPayload({
      status: "CANCELLED",
      refundAmount: 13_000,
      paymentMethod: "cash",
      refundDone: true,
    })).not.toThrow();
  });

  it.each([
    "password",
    "passwordHash",
    "token",
    "token_hash",
    "phone",
    "phoneEnc",
    "accountNumber",
    "account_number_enc",
    "계좌번호",
    "전화번호",
    "email",
    "이메일",
  ])("민감 키 %s를 거부한다", (key) => {
    expect(() => assertSafeAuditPayload({ [key]: "secret" })).toThrow(/민감 필드/);
  });

  it("자유 입력 사유의 이메일과 긴 번호를 가린다", () => {
    const value = safeAuditReason("연락 test@example.com / 010-1234-5678");
    expect(value).not.toContain("test@example.com");
    expect(value).not.toContain("010-1234-5678");
  });
});
