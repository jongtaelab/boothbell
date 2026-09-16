/**
 * 지금 요청한 사람 — 화면·Server Action 이 권한을 확인하는 **유일한 입구** (DAL).
 *
 * proxy.ts 는 쿠키가 있는지만 본다(낙관적 검사). **진짜 검사는 여기서 한다.**
 * Next 16 문서도 proxy 를 유일한 방어선으로 쓰지 말라고 한다 (authentication.md).
 *
 * 화면을 숨기는 것은 권한이 아니다 (04 §4.5). Server Action 마다 requireAccount() 를 부른다.
 */
import { cache } from "react";
import { redirect } from "next/navigation";
import type { BoothContext } from "@/lib/db/context";
import { readSessionToken } from "./cookie";
import { resolveSession, type ResolvedSession } from "./session";
import type { AccessContext } from "@/lib/policy";

/** 한 요청에서 여러 번 불러도 DB 는 한 번만 본다 */
export const getSession = cache(async (): Promise<ResolvedSession | null> => {
  return resolveSession(await readSessionToken());
});

/** 로그인 안 했으면 /login 으로. 끝난 세션의 쿠키는 다음 로그인이 덮어쓴다. */
export async function requireAccount(): Promise<ResolvedSession> {
  const s = await getSession();
  if (!s) redirect("/login");
  // 가입이 이메일 코드로 바뀌어(D-092) 새로는 생기지 않는다. 예전 방식 계정을 막는 안전장치로 남긴다 —
  // 로그인 화면이 "다시 가입" 을 안내한다 (lib/auth/log-in.ts)
  if (!s.emailVerified) redirect("/login");
  return s;
}

/** B4 부스 설정 · B5 기기 · 메뉴 삭제 — owner 만 (04 §2) */
export async function requireOwner(): Promise<ResolvedSession> {
  const s = await requireAccount();
  if (s.role !== "owner") redirect("/app");
  return s;
}

/** 세션 → withBooth 에 넘길 컨텍스트. 여기서부터 RLS 가 booth_id 를 강제한다 */
export function boothContext(s: ResolvedSession): Extract<BoothContext, { type: "account" }> {
  return { type: "account", boothId: s.boothId, accountId: s.accountId, role: s.role };
}

export function accountAccess(s: ResolvedSession): AccessContext {
  return { actor: boothContext(s), boothStatus: s.boothStatus, entitlement: s.entitlement, emailVerified: s.emailVerified };
}
