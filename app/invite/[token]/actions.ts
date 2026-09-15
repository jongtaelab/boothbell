"use server";

import { redirect } from "next/navigation";
import { clientMeta, setSessionCookie } from "@/lib/auth";
import { actionError, fail, type ActionResult } from "@/lib/action-error";
import { acceptInvite } from "@/lib/team";

/** 성공하면 이동하므로 돌려주는 값은 실패뿐이다. */
export async function acceptInviteAction(_previous: ActionResult | null, data: FormData): Promise<ActionResult> {
  let result: Awaited<ReturnType<typeof acceptInvite>>;
  try {
    result = await acceptInvite({ token: data.get("token"), name: data.get("name"), password: data.get("password") }, await clientMeta());
  } catch (error) {
    return fail(actionError(error, "초대를 수락하지 못했습니다. 잠시 후 다시 시도해 주세요."));
  }
  if (!result.ok) return fail(result.error);
  await setSessionCookie(result.token, result.expiresAt);
  redirect("/app");
}
