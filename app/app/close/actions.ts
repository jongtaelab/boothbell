"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { clientMeta, requireAccount } from "@/lib/auth";
import * as businessDayDomain from "@/lib/domain/business-day";
import { actionError } from "@/lib/action-error";

export type CloseResult = { ok: true; expectedCash: number; difference: number; cancelledPending: number } | { ok: false; error: string };

export async function closeBusinessDayAction(input: unknown): Promise<CloseResult> {
  const session = await requireAccount();
  if (session.boothStatus !== "active") return { ok: false, error: "지금은 마감할 수 없습니다" };
  const parsed = z.object({ countedCash: z.coerce.number().int().min(0).max(100_000_000), cashNote: z.string().trim().max(300).optional() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "센 현금과 메모를 확인해 주세요" };
  try {
    const result = await businessDayDomain.closeBusinessDay(session, parsed.data, await clientMeta());
    revalidatePath("/app"); revalidatePath("/app/close"); revalidatePath("/app/report");
    return { ok: true, expectedCash: result.expectedCash, difference: result.difference, cancelledPending: result.cancelledPending };
  } catch (error) {
    return { ok: false, error: actionError(error, "마감하지 못했습니다") };
  }
}
