"use server";

import { orderInputSchema } from "@/lib/kiosk/order-input";
import { actionError } from "@/lib/action-error";
import { PolicyError } from "@/lib/policy";
import { clientMeta } from "@/lib/auth";
import { ConflictError } from "@/lib/db/context";
import { createKioskOrder } from "@/lib/domain/kiosk-orders";
import { getKioskSession } from "@/lib/kiosk";

type CreateResult =
  | { ok: true; orderId: string }
  | { ok: false; error: string; reauth?: boolean; uncertain?: boolean };

export async function createKioskOrderAction(
  input: unknown,
): Promise<CreateResult> {
  let session;
  try {
    session = await getKioskSession();
  } catch {
    return {
      ok: false,
      uncertain: true,
      error: "연결을 확인하지 못했어요. 같은 주문을 다시 확인해 주세요",
    };
  }
  if (!session || session.mode !== "order")
    return { ok: false, error: "기기를 다시 연결해 주세요", reauth: true };
  if (session.boothStatus !== "active")
    return {
      ok: false,
      uncertain: true,
      error: "지금은 주문을 받을 수 없습니다",
    };
  const parsed = orderInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "장바구니와 결제 방법을 확인해 주세요" };
  try {
    const created = await createKioskOrder(
      session,
      parsed.data,
      await clientMeta(),
    );
    return { ok: true, orderId: created.order.id };
  } catch (error) {
    if (error instanceof PolicyError)
      return {
        ok: false,
        uncertain: true,
        error: actionError(error, "운영자에게 문의해 주세요"),
      };
    if (error instanceof ConflictError)
      return { ok: false, error: actionError(error, "주문할 수 없습니다") };
    return {
      ok: false,
      uncertain: true,
      error:
        "주문 결과를 확인하지 못했어요. 다시 확인해도 중복 주문되지 않습니다",
    };
  }
}
