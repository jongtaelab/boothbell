import { describe, expect, it } from "vitest";
import { operationInputError } from "@/lib/operation-input";

describe("운영 확인창 입력", () => {
  it.each(["", " ", "-5000", "5000.5", "5e3", "5,00", "5000원", "100000001"])("잘못된 현금 %s를 거부한다", (value) => {
    expect(operationInputError(value, 5000)).not.toBeNull();
  });
  it("주문 금액과 상한 사이의 정수만 받는다", () => {
    expect(operationInputError("4,999", 5000)).not.toBeNull();
    expect(operationInputError("5,000", 5000)).toBeNull();
    expect(operationInputError("100000000", 5000)).toBeNull();
    expect(operationInputError("0", 0)).toBeNull();
  });
  it("취소 사유는 공백을 제외해 1~200자", () => {
    expect(operationInputError(" \n ")).not.toBeNull();
    expect(operationInputError("가".repeat(201))).not.toBeNull();
    expect(operationInputError(" 단순 변심 ")).toBeNull();
  });
});
