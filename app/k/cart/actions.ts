"use server";

import { orderInputSchema } from "@/lib/kiosk/order-input";
import { actionError, fail, ok, type ActionResult } from "@/lib/action-error";
import { PolicyError } from "@/lib/policy";
import { clientMeta } from "@/lib/auth";
import { ConflictError } from "@/lib/db/context";
import { createKioskOrder } from "@/lib/domain/kiosk-orders";
import { requireKiosk } from "@/lib/kiosk";

/** reauth: 기기 연결을 다시 해야 한다 · uncertain: 주문이 만들어졌는지 모른다(같은 주문을 다시 확인) */
type CreateResult = ActionResult<
  { orderId: string },
  { reauth?: boolean; uncertain?: boolean }
>;

export async function createKioskOrderAction(
  input: unknown,
): Promise<CreateResult> {
  let session;
  try {
    session = await requireKiosk("order");
  } catch {
    return fail("연결을 확인하지 못했어요. 같은 주문을 다시 확인해 주세요", {
      uncertain: true,
    });
  }
  if (!session)
    return fail("기기를 다시 연결해 주세요", { reauth: true });
  if (session.boothStatus !== "active")
    return fail("지금은 주문을 받을 수 없습니다", { uncertain: true });
  const parsed = orderInputSchema.safeParse(input);
  if (!parsed.success)
    return fail("장바구니와 결제 방법을 확인해 주세요");
  try {
    const created = await createKioskOrder(
      session,
      parsed.data,
      await clientMeta(),
    );
    return ok({ orderId: created.order.id });
  } catch (error) {
    if (error instanceof PolicyError)
      return fail(actionError(error, "운영자에게 문의해 주세요"), {
        uncertain: true,
      });
    if (error instanceof ConflictError)
      return fail(actionError(error, "주문할 수 없습니다"));
    return fail(
      "주문 결과를 확인하지 못했어요. 다시 확인해도 중복 주문되지 않습니다",
      { uncertain: true },
    );
  }
}
