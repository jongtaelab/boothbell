"use server";

import { redirect } from "next/navigation";
import { clientMeta, setSessionCookie } from "@/lib/auth";
import { acceptInvite } from "@/lib/team";

export type InviteState = { error?: string };

export async function acceptInviteAction(_previous: InviteState, data: FormData): Promise<InviteState> {
  const result = await acceptInvite({ token: data.get("token"), name: data.get("name"), password: data.get("password") }, await clientMeta());
  if (!result.ok) return { error: result.error };
  await setSessionCookie(result.token, result.expiresAt);
  redirect("/app");
}
