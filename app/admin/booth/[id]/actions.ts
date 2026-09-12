"use server";

import { z } from "zod";
import { adminData, adminRead, setBoothState, adjustSubscription, revealContact } from "@/lib/admin";
import { adminTarget } from "@/lib/admin/validate";

export async function readBoothAction(raw: unknown) {
  try {
    const input = adminTarget.parse(raw);
    const data = await adminRead(input.reason, tx => adminData.boothDetail(tx, input.boothId), {type:"booth",id:input.boothId,boothId:input.boothId});
    if (!data) return { error:"로그인 상태와 부스가 존재하는지 확인해 주세요." } as const;
    return { data } as const;
  } catch (error) {
    return {error:error instanceof z.ZodError ? error.issues[0]?.message ?? "입력을 확인해 주세요." : "부스 정보를 조회하지 못했습니다. 다시 로그인한 뒤 시도해 주세요."} as const;
  }
}
export type BoothDetail = NonNullable<Awaited<ReturnType<typeof readBoothAction>>["data"]>;

export async function changeBoothAction(kind: "state" | "subscription", raw: unknown) {
  try {
    if (kind === "state") await setBoothState(raw);
    else if (kind === "subscription") await adjustSubscription(raw);
    else return {error:"지원하지 않는 작업입니다."};
    return {ok:true} as const;
  } catch (error) {
    return {error:error instanceof z.ZodError ? error.issues[0]?.message ?? "입력을 확인해 주세요." : "변경하지 못했습니다. 현재 상태와 기간을 새로 조회하고 다시 시도해 주세요."};
  }
}
export async function revealContactAction(raw: unknown) {
  try { return {phone:await revealContact(raw)}; }
  catch { return {error:"연락처를 조회하지 못했습니다. 사유·로그인 상태·보존기한을 확인해 주세요."}; }
}
