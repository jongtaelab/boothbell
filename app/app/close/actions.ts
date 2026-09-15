"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { clientMeta, requireAccount } from "@/lib/auth";
import * as businessDayDomain from "@/lib/domain/business-day";
import { actionError, fail, ok, type ActionResult } from "@/lib/action-error";

export type CloseResult = ActionResult<{ expectedCash: number; difference: number; cancelledPending: number }>;

export async function closeBusinessDayAction(input: unknown): Promise<CloseResult> {
  const session = await requireAccount();
  if (session.boothStatus !== "active") return fail("지금은 마감할 수 없습니다");
  const parsed = z.object({ countedCash: z.coerce.number().int().min(0).max(100_000_000), cashNote: z.string().trim().max(300).optional() }).safeParse(input);
  if (!parsed.success) return fail("센 현금과 메모를 확인해 주세요");
  try {
    const result = await businessDayDomain.closeBusinessDay(session, parsed.data, await clientMeta());
    revalidatePath("/app"); revalidatePath("/app/close"); revalidatePath("/app/report");
    return ok({ expectedCash: result.expectedCash, difference: result.difference, cancelledPending: result.cancelledPending });
  } catch (error) {
    return fail(actionError(error, "마감하지 못했습니다"));
  }
}
