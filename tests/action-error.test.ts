/** Server Action 이 운영자에게 보여줄 오류 문구만 통과시키는지. DB 없이 돈다. */
import { describe, expect, it } from "vitest";
import { actionError } from "@/lib/action-error";
import { ConflictError, DomainError } from "@/lib/db/context";
import { assertTransition, computeChange } from "@/lib/order-status";

describe("운영자 오류 문구", () => {
  it("도메인 오류 문구는 그대로, 내부 오류는 대체 문구로 보여준다", () => {
    expect(actionError(new DomainError("받은 금액을 입력해 주세요."), "주문을 처리하지 못했습니다")).toBe("받은 금액을 입력해 주세요.");
    expect(actionError(new ConflictError(), "주문을 처리하지 못했습니다")).toBe("다른 기기에서 이미 처리했습니다.");
    expect(actionError(new Error('relation "order" does not exist'), "주문을 처리하지 못했습니다")).toBe("주문을 처리하지 못했습니다");
  });

  it("현금이 모자라거나 설정과 맞지 않는 전이는 운영자가 읽을 수 있는 도메인 오류다", () => {
    expect(() => computeChange(13000, 10000)).toThrow(DomainError);
    expect(actionError(captured(() => computeChange(13000, 10000)), "대체")).toBe("주문 금액보다 적어요.");
    const transition = captured(() => assertTransition("PENDING", "PAID", 1));
    expect(transition).toBeInstanceOf(DomainError);
    expect(actionError(transition, "대체")).not.toContain("PENDING");
    // 정수 검사는 입력 검증(zod)이 먼저 막는 내부 불변식이라 일반 오류로 둔다
    expect(captured(() => computeChange(13000, 13000.5))).not.toBeInstanceOf(DomainError);
  });
});

function captured(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("오류가 나지 않았습니다");
}
