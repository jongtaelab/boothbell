"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { actionError, fail, ok, type ActionResult } from "@/lib/action-error";
import { changeSubscriptionStartDate } from "@/lib/domain/billing/change-start-date";

export async function changeStartDateAction(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const session = await requireOwner();
  try {
    await changeSubscriptionStartDate(session, {
      startDate: String(formData.get("startDate") ?? ""),
      confirmedElapsed: formData.get("confirmedElapsed") === "on",
    });
    revalidatePath("/app/account/billing");
    revalidatePath("/app");
    return ok();
  } catch (error) {
    return fail(actionError(error, "시작일을 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요."));
  }
}
