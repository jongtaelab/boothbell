"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { clientMeta, requireAccount } from "@/lib/auth";
import * as boothDomain from "@/lib/domain/booth";
import * as orderDomain from "@/lib/domain/orders";
import * as businessDayDomain from "@/lib/domain/business-day";
import { ORDER_STATUS, PAYMENT_METHODS } from "@/lib/order-status";
import { actionError, fail, ok, type ActionResult } from "@/lib/action-error";

export type OperationResult = ActionResult<{ message?: string }>;
export type PaymentResult = ActionResult<{ undoStatus?: "PAID" | "PREPARING" }>;

function refreshOperations() {
  revalidatePath("/app");
  revalidatePath("/app/cooking");
  revalidatePath("/app/close");
}

export async function openBusinessDayAction(input: unknown): Promise<OperationResult> {
  const session = await requireAccount();
  if (session.boothStatus !== "active") return fail("세팅을 완료한 활성 부스만 영업을 시작할 수 있습니다");
  const parsed = z.object({ serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), openingCash: z.coerce.number().int().min(0).max(100_000_000) }).safeParse(input);
  if (!parsed.success) return fail("날짜와 시작 현금을 확인해 주세요");
  try {
    await businessDayDomain.openBusinessDay(session, parsed.data, await clientMeta());
    refreshOperations();
    return ok();
  } catch (error) {
    return fail(actionError(error, "영업을 시작하지 못했습니다"));
  }
}

export async function completeSetupAction(): Promise<OperationResult> {
  const session = await requireAccount();
  if (session.role !== "owner") return fail("부스 주인만 세팅을 완료할 수 있습니다");
  if (session.boothStatus !== "setup") return fail("이미 세팅을 마쳤거나 지금은 활성화할 수 없습니다");
  try {
    await boothDomain.activateBooth(session, await clientMeta());
    revalidatePath("/app", "layout");
    return ok();
  } catch (error) {
    return fail(actionError(error, "세팅을 완료하지 못했습니다"));
  }
}

export async function changeOrderStatusAction(input: unknown): Promise<PaymentResult> {
  const session = await requireAccount();
  if (session.boothStatus !== "active") return fail("지금은 주문을 처리할 수 없습니다");
  const parsed = z.object({
    orderId: z.string().uuid(),
    from: z.enum(ORDER_STATUS),
    to: z.enum(ORDER_STATUS),
    reason: z.string().trim().max(200).optional(),
    cashReceived: z.coerce.number().int().min(0).max(100_000_000).optional(),
  }).safeParse(input);
  if (!parsed.success) return fail("처리할 주문 정보를 다시 확인해 주세요");
  try {
    await orderDomain.changeOrderStatus(session, {
      orderId: parsed.data.orderId,
      expectedFrom: parsed.data.from,
      to: parsed.data.to,
      reason: parsed.data.reason,
      cashReceived: parsed.data.cashReceived,
    }, await clientMeta());
    const target = parsed.data.from === "PENDING" && (parsed.data.to === "PAID" || parsed.data.to === "PREPARING")
      ? parsed.data.to
      : undefined;
    refreshOperations();
    return ok({ undoStatus: target });
  } catch (error) {
    return fail(actionError(error, "주문을 처리하지 못했습니다"));
  }
}

export async function undoPaymentConfirmationAction(input: unknown): Promise<OperationResult> {
  const session = await requireAccount();
  if (session.boothStatus !== "active") return fail("지금은 주문을 처리할 수 없습니다");
  const parsed = z.object({ orderId: z.string().uuid(), expectedStatus: z.enum(["PAID", "PREPARING"]) }).safeParse(input);
  if (!parsed.success) return fail("실행 취소할 주문을 찾을 수 없습니다");
  try {
    await orderDomain.undoPaymentConfirmation(session, parsed.data, await clientMeta());
    refreshOperations();
    return ok();
  } catch (error) {
    return fail(actionError(error, "실행 취소하지 못했습니다"));
  }
}

export async function changePaymentAction(input: unknown): Promise<OperationResult> {
  const session = await requireAccount();
  if (session.boothStatus !== "active") return fail("지금은 주문을 처리할 수 없습니다");
  const parsed = z.object({ orderId: z.string().uuid(), to: z.enum(PAYMENT_METHODS), cashReceived: z.coerce.number().int().min(0).max(100_000_000).optional() }).safeParse(input);
  if (!parsed.success) return fail("결제 방법을 다시 확인해 주세요");
  try {
    await orderDomain.changePaymentMethod(session, parsed.data, await clientMeta());
    refreshOperations();
    return ok();
  } catch (error) {
    return fail(actionError(error, "결제 방법을 바꾸지 못했습니다"));
  }
}

export async function markRefundDoneAction(orderId: string): Promise<OperationResult> {
  const session = await requireAccount();
  if (session.boothStatus !== "active") return fail("지금은 주문을 처리할 수 없습니다");
  const parsed = z.string().uuid().safeParse(orderId);
  if (!parsed.success) return fail("주문을 찾을 수 없습니다");
  try {
    await orderDomain.markRefundCompleted(session, parsed.data, await clientMeta());
    refreshOperations();
    return ok();
  } catch (error) {
    return fail(actionError(error, "환불 상태를 바꾸지 못했습니다"));
  }
}
