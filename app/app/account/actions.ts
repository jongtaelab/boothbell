"use server";
import { redirect } from "next/navigation";
import { clearSessionCookie, requireAccount } from "@/lib/auth";
import { clientMeta } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/action-error";
import { revokeOwnOtherSessions } from "@/lib/domain/team";
import { requestWithdrawal, setRecoveryCookie } from "@/lib/withdrawal";
import { isSharedReviewBooth } from "@/lib/policy";

const text = (fd: FormData, key: string) => typeof fd.get(key) === "string" ? String(fd.get(key)) : "";

/** 성공하면 이동하므로 돌려주는 값은 실패뿐이다. code 는 WithdrawalErrorCode */
export async function requestWithdrawalAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const s = await requireAccount();
  if (fd.get("acknowledge") !== "on") return fail("삭제 범위와 복구 가능 여부를 확인해 주세요.", { code: "INVALID_CONFIRMATION" });
  const result = await requestWithdrawal(s, {
    password: text(fd, "password"),
    scope: text(fd, "scope") === "booth" ? "booth" : "account",
    mode: text(fd, "mode") === "immediate" ? "immediate" : "grace",
    confirmation: text(fd, "confirmation"), boothName: text(fd, "boothName"),
  });
  if (!result.ok) return fail(result.error, { code: result.code });
  if (result.recoveryToken) await setRecoveryCookie(result.recoveryToken, result.purgeAt);
  await clearSessionCookie();
  redirect(result.recoveryToken ? "/account/restore?requested=1" : "/login?withdrawn=1");
}

export async function revokeOtherSessionsAction(): Promise<void> {
  const s = await requireAccount();
  if (isSharedReviewBooth(s.boothId)) redirect("/app/account");
  await revokeOwnOtherSessions(s, await clientMeta());
  redirect("/app/account?sessions=revoked");
}
