"use server";
import { redirect } from "next/navigation";
import { clearRecoveryCookie, readRecoveryCookie, restoreWithdrawal } from "@/lib/withdrawal";
export type RestoreState = { error?: string };
export async function restoreAction(_: RestoreState, fd: FormData): Promise<RestoreState> {
  const token = await readRecoveryCookie();
  const password = typeof fd.get("password") === "string" ? String(fd.get("password")) : "";
  if (!token) return { error: "이 브라우저에서 복구할 탈퇴 요청을 찾을 수 없습니다." };
  const result = await restoreWithdrawal(token, password);
  if (!result.ok) return { error: result.error };
  await clearRecoveryCookie();
  redirect("/login?restored=1");
}
