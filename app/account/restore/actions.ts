"use server";
import { redirect } from "next/navigation";
import { fail, type ActionResult } from "@/lib/action-error";
import { clearRecoveryCookie, readRecoveryCookie, restoreWithdrawal } from "@/lib/withdrawal";
export async function restoreAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const token = await readRecoveryCookie();
  const password = typeof fd.get("password") === "string" ? String(fd.get("password")) : "";
  if (!token) return fail("이 브라우저에서 복구할 탈퇴 요청을 찾을 수 없습니다.");
  const result = await restoreWithdrawal(token, password);
  if (!result.ok) return fail(result.error);
  await clearRecoveryCookie();
  redirect("/login?restored=1");
}
