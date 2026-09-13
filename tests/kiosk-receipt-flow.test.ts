import { describe, expect, it } from "vitest";
import {
  CASH_RECEIPT_SECONDS,
  TRANSFER_RECEIPT_SECONDS,
  hideReceiptFromCustomer,
  receiptResetSeconds,
} from "@/lib/kiosk/receipt-flow";

describe("구매자 결제 안내 자동 초기화", () => {
  it("정보가 많은 계좌이체는 15초, 현금은 8초 보여준다", () => {
    expect(receiptResetSeconds("transfer")).toBe(TRANSFER_RECEIPT_SECONDS);
    expect(receiptResetSeconds("cash")).toBe(CASH_RECEIPT_SECONDS);
    expect(TRANSFER_RECEIPT_SECONDS).toBeGreaterThan(CASH_RECEIPT_SECONDS);
  });

  it("취소 상태만 손님 영수증에서 즉시 숨긴다", () => {
    expect(hideReceiptFromCustomer("CANCELLED")).toBe(true);
    for (const status of ["PENDING", "PAID", "PREPARING", "COMPLETED"] as const)
      expect(hideReceiptFromCustomer(status)).toBe(false);
  });
});
