"use server";

import { z } from "zod";
import { businessDay, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { ConflictError } from "@/lib/db/context";
import { getKioskSession, kioskContext } from "@/lib/kiosk";

type CreateResult = { ok: true; orderId: string } | { ok: false; error: string; reauth?: boolean };

const inputSchema = z.object({
  paymentMethod: z.enum(["transfer", "cash"]),
  idempotencyKey: z.string().uuid(),
  lines: z.array(z.object({ menuItemId: z.string().uuid(), quantity: z.number().int().min(1).max(99) })).min(1).max(100),
});

export async function createKioskOrderAction(input: unknown): Promise<CreateResult> {
  const session = await getKioskSession();
  if (!session || session.mode !== "order") return { ok: false, error: "기기를 다시 연결해 주세요", reauth: true };
  if (session.boothStatus !== "active") return { ok: false, error: "지금은 주문을 받을 수 없습니다" };
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "장바구니와 결제 방법을 확인해 주세요" };
  try {
    const created = await withBooth(kioskContext(session), async (tx) => {
      const day = await businessDay.requireOpenBusinessDay(tx);
      return orders.createOrder(tx, {
        boothId: session.boothId,
        kioskId: session.kioskId,
        serviceDate: day.serviceDate,
        lines: parsed.data.lines,
        idempotencyKey: parsed.data.idempotencyKey,
        paymentMethod: parsed.data.paymentMethod,
      });
    });
    return { ok: true, orderId: created.order.id };
  } catch (error) {
    if (error instanceof ConflictError) return { ok: false, error: error.message };
    return { ok: false, error: "주문을 만들지 못했습니다. 잠시 후 다시 시도해 주세요" };
  }
}
