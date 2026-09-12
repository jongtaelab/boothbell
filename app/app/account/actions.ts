"use server";
import { redirect } from "next/navigation";
import { clearSessionCookie, requireAccount } from "@/lib/auth";
import { clientMeta } from "@/lib/auth";
import { revokeOwnOtherSessions } from "@/lib/domain/team";
import { requestWithdrawal, setRecoveryCookie } from "@/lib/withdrawal";

export type WithdrawalFormState = { error?: string; code?: string };
const text = (fd: FormData, key: string) => typeof fd.get(key) === "string" ? String(fd.get(key)) : "";

export async function requestWithdrawalAction(_: WithdrawalFormState, fd: FormData): Promise<WithdrawalFormState> {
  const s = await requireAccount();
  if (fd.get("acknowledge") !== "on") return { error: "삭제 범위와 복구 가능 여부를 확인해 주세요.", code: "INVALID_CONFIRMATION" };
  const result = await requestWithdrawal(s, {
    password: text(fd, "password"),
    scope: text(fd, "scope") === "booth" ? "booth" : "account",
    mode: text(fd, "mode") === "immediate" ? "immediate" : "grace",
    confirmation: text(fd, "confirmation"), boothName: text(fd, "boothName"),
  });
  if (!result.ok) return { error: result.error, code: result.code };
  if (result.recoveryToken) await setRecoveryCookie(result.recoveryToken, result.purgeAt);
  await clearSessionCookie();
  redirect(result.recoveryToken ? "/account/restore?requested=1" : "/login?withdrawn=1");
}

export async function revokeOtherSessionsAction(): Promise<void> {
  const s = await requireAccount();
  await revokeOwnOtherSessions(s, await clientMeta());
  redirect("/app/account?sessions=revoked");
}
