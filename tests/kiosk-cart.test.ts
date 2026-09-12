import { describe, expect, it } from "vitest";
import {
  changeQuantity,
  emptyCart,
  reconcileCart,
  restoreCart,
  IDLE_MS,
} from "@/lib/kiosk/cart";
import { orderInputSchema } from "@/lib/kiosk/order-input";
const id = "11111111-1111-4111-8111-111111111111";
const item = { id, name: "떡볶이", price: 4000, imageUrl: null };
const attempt = {
  idempotencyKey: "22222222-2222-4222-8222-222222222222",
  paymentMethod: "cash" as const,
  lines: [{ menuItemId: id, quantity: 1, expectedPrice: 4000 }],
};
describe("구매자 장바구니 복구와 입력 경계", () => {
  it("새로고침에 수량과 가격을 복구한다", () => {
    const state = {
      ...emptyCart("device:day", 100),
      lines: [{ ...item, quantity: 2 }],
    };
    expect(restoreCart(JSON.stringify(state), 101)).toEqual(state);
  });
  it("60초 무조작한 장바구니와 완료 안내는 다음 손님에게 남기지 않는다", () => {
    expect(
      restoreCart(
        JSON.stringify({
          ...emptyCart("d", 100),
          lines: [{ ...item, quantity: 1 }],
          receiptId: id,
        }),
        100 + IDLE_MS,
      ),
    ).toMatchObject({ lines: [], receiptId: null });
  });
  it("응답 유실 시 무조작·새로고침 뒤에도 동일한 멱등키와 요청을 유지한다", () => {
    const value = { ...emptyCart("d", 100), attempt };
    expect(
      restoreCart(JSON.stringify(value), 100 + IDLE_MS * 10).attempt,
    ).toEqual(attempt);
  });
  it.each([
    "{",
    "null",
    JSON.stringify({ version: 99 }),
    JSON.stringify({ ...emptyCart(), lines: [{ ...item, quantity: -1 }] }),
  ])("손상된 저장소를 안전하게 비운다: %s", (raw) => {
    expect(restoreCart(raw).lines).toEqual([]);
  });
  it("미래 시각·중복 메뉴를 거부한다", () => {
    expect(
      restoreCart(JSON.stringify({ ...emptyCart("d", 200), attempt }), 100)
        .attempt,
    ).toBeNull();
    expect(
      restoreCart(
        JSON.stringify({
          ...emptyCart("d", 1),
          lines: [
            { ...item, quantity: 1 },
            { ...item, quantity: 1 },
          ],
        }),
        2,
      ).lines,
    ).toEqual([]);
  });
  it("품절·삭제 항목을 제거하고 바뀐 이름·가격을 반영한다", () => {
    expect(
      reconcileCart(
        [{ ...item, quantity: 2 }],
        [{ ...item, price: 4500, name: "새 메뉴", isSoldOut: false }],
      ),
    ).toEqual([{ ...item, price: 4500, name: "새 메뉴", quantity: 2 }]);
    expect(
      reconcileCart([{ ...item, quantity: 2 }], [{ ...item, isSoldOut: true }]),
    ).toEqual([]);
    expect(reconcileCart([{ ...item, quantity: 2 }], [])).toEqual([]);
  });
  it("99개 상한·전체 500개 상한·0개 제거·비정수 거부", () => {
    expect(changeQuantity([], item, 100)[0]?.quantity).toBe(99);
    const lines = Array.from({ length: 5 }, (_, i) => ({
      ...item,
      id: String(i),
      quantity: 99,
    }));
    expect(changeQuantity(lines, item, 20).at(-1)?.quantity).toBe(5);
    expect(changeQuantity([{ ...item, quantity: 1 }], item, 0)).toEqual([]);
    expect(changeQuantity([], item, NaN)).toEqual([]);
  });
  it("서버 입력은 확인 가격·정수 수량·유일 메뉴·총수량을 요구한다", () => {
    expect(orderInputSchema.safeParse(attempt).success).toBe(true);
    expect(
      orderInputSchema.safeParse({
        ...attempt,
        lines: [{ menuItemId: id, quantity: 1 }],
      }).success,
    ).toBe(false);
    expect(
      orderInputSchema.safeParse({
        ...attempt,
        lines: [...attempt.lines, ...attempt.lines],
      }).success,
    ).toBe(false);
    expect(
      orderInputSchema.safeParse({
        ...attempt,
        lines: [{ ...attempt.lines[0], quantity: 1.5 }],
      }).success,
    ).toBe(false);
  });
});
