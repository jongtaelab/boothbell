"use server";

import { fail, ok, type ActionResult } from "@/lib/action-error";
import { adminData, adminRead, setBoothState, adjustSubscription, revealContact } from "@/lib/admin";
import { adminTarget, boothStateInput, subscriptionInput } from "@/lib/admin/validate";

export type BoothDetail = NonNullable<Awaited<ReturnType<typeof adminData.boothDetail>>>;

export async function readBoothAction(raw: unknown): Promise<ActionResult<{ data: BoothDetail }>> {
  const parsed = adminTarget.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "입력을 확인해 주세요.");
  const input = parsed.data;
  try {
    const data = await adminRead(input.reason, tx => adminData.boothDetail(tx, input.boothId), {type:"booth",id:input.boothId,boothId:input.boothId});
    if (!data) return fail("로그인 상태와 부스가 존재하는지 확인해 주세요.");
    return ok({ data });
  } catch {
    return fail("부스 정보를 조회하지 못했습니다. 다시 로그인한 뒤 시도해 주세요.");
  }
}

export async function changeBoothAction(kind: "state" | "subscription", raw: unknown): Promise<ActionResult> {
  const schema = kind === "state" ? boothStateInput : kind === "subscription" ? subscriptionInput : null;
  if (!schema) return fail("지원하지 않는 작업입니다.");
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "입력을 확인해 주세요.");
  try {
    if (kind === "state") await setBoothState(parsed.data);
    else await adjustSubscription(parsed.data);
    return ok();
  } catch {
    return fail("변경하지 못했습니다. 현재 상태와 기간을 새로 조회하고 다시 시도해 주세요.");
  }
}
export async function revealContactAction(raw: unknown): Promise<ActionResult<{ phone: string }>> {
  try { return ok({ phone: await revealContact(raw) }); }
  catch { return fail("연락처를 조회하지 못했습니다. 사유·로그인 상태·보존기한을 확인해 주세요."); }
}
