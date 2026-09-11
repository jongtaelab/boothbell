"use server";

import { redirect } from "next/navigation";
import { clientMeta } from "@/lib/auth";
import { pairKiosk, setKioskCookie } from "@/lib/kiosk";

export type PairState = { error?: string };

export async function pairAction(_previous: PairState, data: FormData): Promise<PairState> {
  const code = String(data.get("code") ?? "").replace(/\D/g, "");
  const result = await pairKiosk(code, await clientMeta());
  if (!result.ok) return { error: result.error };
  await setKioskCookie(result.token);
  redirect(result.kiosk.mode === "display" ? "/k/display" : "/k/menu");
}
