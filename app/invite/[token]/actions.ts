"use server";

import { redirect } from "next/navigation";
import { clientMeta, setSessionCookie } from "@/lib/auth";
import { actionError } from "@/lib/action-error";
import { acceptInvite } from "@/lib/team";

export type InviteState = { error?: string };

export async function acceptInviteAction(_previous: InviteState, data: FormData): Promise<InviteState> {
  let result: Awaited<ReturnType<typeof acceptInvite>>;
  try {
    result = await acceptInvite({ token: data.get("token"), name: data.get("name"), password: data.get("password") }, await clientMeta());
  } catch (error) {
    return { error: actionError(error, "초대를 수락하지 못했습니다. 잠시 후 다시 시도해 주세요.") };
  }
  if (!result.ok) return { error: result.error };
  await setSessionCookie(result.token, result.expiresAt);
  redirect("/app");
}
