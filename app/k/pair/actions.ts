"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, type ActionResult } from "@/lib/action-error";
import { clientMeta } from "@/lib/auth";
import { pairKiosk, setKioskCookie } from "@/lib/kiosk";

const pairCode = z
  .string()
  .transform((value) => value.replace(/\D/g, ""))
  .refine((value) => /^\d{6}$/.test(value), "6자리 코드를 확인해 주세요");

/** 성공하면 이동하므로 돌려주는 값은 실패뿐이다. */
export async function pairAction(
  _previous: ActionResult | null,
  data: FormData,
): Promise<ActionResult> {
  const parsed = pairCode.safeParse(String(data.get("code") ?? ""));
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "6자리 코드를 확인해 주세요");
  let result;
  try {
    result = await pairKiosk(parsed.data, await clientMeta());
  } catch {
    return fail("연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요");
  }
  if (!result.ok) return fail(result.error);
  await setKioskCookie(result.token);
  redirect(result.kiosk.mode === "display" ? "/k/display" : "/k/menu");
}
