"use server";

import { redirect } from "next/navigation";
import { clientMeta } from "@/lib/auth";
import { pairKiosk, setKioskCookie } from "@/lib/kiosk";

export type PairState = { error?: string };

export async function pairAction(
  _previous: PairState,
  data: FormData,
): Promise<PairState> {
  const code = String(data.get("code") ?? "").replace(/\D/g, "");
  let result;
  try {
    result = await pairKiosk(code, await clientMeta());
  } catch {
    return {
      error: "연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요",
    };
  }
  if (!result.ok) return { error: result.error };
  await setKioskCookie(result.token);
  redirect(result.kiosk.mode === "display" ? "/k/display" : "/k/menu");
}
