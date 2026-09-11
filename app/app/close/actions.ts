"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { boothContext, requireAccount } from "@/lib/auth";
import { businessDay } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";

export type CloseResult = { ok: true; expectedCash: number; difference: number; cancelledPending: number } | { ok: false; error: string };

export async function closeBusinessDayAction(input: unknown): Promise<CloseResult> {
  const session = await requireAccount();
  if (session.boothStatus !== "active") return { ok: false, error: "지금은 마감할 수 없습니다" };
  const parsed = z.object({ countedCash: z.coerce.number().int().min(0).max(100_000_000), cashNote: z.string().trim().max(300).optional() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "센 현금과 메모를 확인해 주세요" };
  try {
    const result = await withBooth(boothContext(session), (tx) => businessDay.closeBusinessDay(tx, { ...parsed.data, closedBy: session.accountId }));
    revalidatePath("/app"); revalidatePath("/app/close"); revalidatePath("/app/report");
    return { ok: true, expectedCash: result.expectedCash, difference: result.difference, cancelledPending: result.cancelledPending };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "마감하지 못했습니다" };
  }
}
