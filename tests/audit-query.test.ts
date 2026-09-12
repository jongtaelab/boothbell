import { describe, expect, it } from "vitest";
import { auditDateRange, auditQuery } from "@/lib/audit/query";
import { safeAuditPayload } from "@/lib/audit/events";

describe("감사 조회 입력과 비식별화", () => {
  it.each([{ from: "2026-02-30" }, { from: "2026-09-13", to: "2026-09-12" }, { page: "-1" }, { page: "1.5" }, { page: "10001" }, { boothId: "bad" }, { action: ["a", "b"] }, { at: "invalid" }])("잘못된 조건 %j 거부", (input) => {
    expect(auditQuery.safeParse(input).success).toBe(false);
  });
  it("한국 시간 하루 전체를 포함한다", () => {
    const range = auditDateRange(auditQuery.parse({ from: "2026-09-12", to: "2026-09-12" }));
    expect(range.from?.toISOString()).toBe("2026-09-11T15:00:00.000Z");
    expect(range.until?.toISOString()).toBe("2026-09-12T15:00:00.000Z");
  });
  it("민감 문자열을 가리고 식별자·순서는 보존한다", () => {
    const id = "12345678-1234-4321-a123-123456789012";
    const result = safeAuditPayload({ name: "test@example.com 010-1234-5678", orderedIds: [id] });
    expect(result?.name).toBe("[이메일 삭제] [번호 삭제]");
    expect(result?.orderedIds).toEqual([id]);
    expect(() => safeAuditPayload({ detail: { token: "secret" } } as never)).toThrow();
    expect(() => safeAuditPayload({ amount: NaN })).toThrow();
  });
});
