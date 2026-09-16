import type { OrderStatus } from "@/lib/order-status";

export const TRANSFER_RECEIPT_SECONDS = 30;
export const CASH_RECEIPT_SECONDS = 20;

export function receiptResetSeconds(method: "transfer" | "cash") {
  return method === "transfer"
    ? TRANSFER_RECEIPT_SECONDS
    : CASH_RECEIPT_SECONDS;
}

export function hideReceiptFromCustomer(status: OrderStatus) {
  return status === "CANCELLED";
}
