"use server";

import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import * as billingDomain from "@/lib/domain/billing";
import { actionError } from "@/lib/action-error";

/**
 * 결제 시작 — 브라우저는 **plan key 와 시작일만** 보낸다.
 * 금액·상품 ID·결제 URL 은 서버가 정한다. → lib/domain/billing/service.ts
 */
export type StartCheckoutResult =
  | { ok: true; url: string; checkoutId: string }
  | { ok: false; error: string };

const schema = z.object({
  planKey: z.string().min(1).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "축제 시작일을 선택해 주세요"),
});

export async function startCheckoutAction(input: unknown): Promise<StartCheckoutResult> {
  const session = await requireOwner();
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요" };
  }
  try {
    const started = await billingDomain.startCheckout(session, parsed.data);
    return { ok: true, url: started.url, checkoutId: started.checkoutId };
  } catch (error) {
    return { ok: false, error: actionError(error, "결제를 시작하지 못했습니다") };
  }
}
