"use server";

import { z } from "zod";
import { clientMeta } from "@/lib/auth";
import { ConflictError } from "@/lib/db/context";
import { createKioskOrder } from "@/lib/domain/kiosk-orders";
import { getKioskSession } from "@/lib/kiosk";

type CreateResult = { ok: true; orderId: string } | { ok: false; error: string; reauth?: boolean };

const inputSchema = z.object({
  paymentMethod: z.enum(["transfer", "cash"]),
  idempotencyKey: z.string().uuid(),
  lines: z.array(z.object({ menuItemId: z.string().uuid(), quantity: z.number().int().min(1).max(99) })).min(1).max(100),
}).superRefine((value, context) => {
  const ids = value.lines.map((line) => line.menuItemId);
  if (new Set(ids).size !== ids.length) context.addIssue({ code: z.ZodIssueCode.custom, message: "중복 메뉴가 있습니다", path: ["lines"] });
  if (value.lines.reduce((sum, line) => sum + line.quantity, 0) > 500) context.addIssue({ code: z.ZodIssueCode.custom, message: "한 주문 수량이 너무 많습니다", path: ["lines"] });
});

export async function createKioskOrderAction(input: unknown): Promise<CreateResult> {
  const session = await getKioskSession();
  if (!session || session.mode !== "order") return { ok: false, error: "기기를 다시 연결해 주세요", reauth: true };
  if (session.boothStatus !== "active") return { ok: false, error: "지금은 주문을 받을 수 없습니다" };
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "장바구니와 결제 방법을 확인해 주세요" };
  try {
    const created = await createKioskOrder(session, parsed.data, await clientMeta());
    return { ok: true, orderId: created.order.id };
  } catch (error) {
    if (error instanceof ConflictError) return { ok: false, error: error.message };
    return { ok: false, error: "주문을 만들지 못했습니다. 잠시 후 다시 시도해 주세요" };
  }
}
