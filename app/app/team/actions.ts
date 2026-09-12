"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { clientMeta, requireOwner } from "@/lib/auth";
import * as teamDomain from "@/lib/domain/team";
import { actionError } from "@/lib/action-error";

type TeamResult = { ok: true; token?: string } | { ok: false; error: string };

function writable(status: string): TeamResult | null {
  return status === "setup" || status === "active" ? null : { ok: false, error: "지금은 팀원을 바꿀 수 없습니다" };
}

export async function createInviteAction(rawEmail: string): Promise<TeamResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.string().trim().toLowerCase().max(254).email("이메일을 확인해 주세요").safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "이메일을 확인해 주세요" };
  try { const { token } = await teamDomain.inviteTeamMember(session, parsed.data, await clientMeta()); revalidatePath("/app/team"); return { ok: true, token }; }
  catch (error) { return { ok: false, error: actionError(error, "초대를 만들지 못했습니다") }; }
}

export async function changeRoleAction(id: string, role: string): Promise<TeamResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.object({ id: z.string().uuid(), role: z.enum(["owner", "staff"]) }).safeParse({ id, role });
  if (!parsed.success) return { ok: false, error: "팀원 정보를 확인해 주세요" };
  try { await teamDomain.changeTeamRole(session, parsed.data.id, parsed.data.role, await clientMeta()); revalidatePath("/app/team"); return { ok: true }; }
  catch (error) { return { ok: false, error: actionError(error, "역할을 바꾸지 못했습니다") }; }
}

export async function removeAccountAction(id: string): Promise<TeamResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success || parsed.data === session.accountId) return { ok: false, error: "내 계정은 내 계정 화면에서 탈퇴해 주세요" };
  try { await teamDomain.removeTeamMember(session, parsed.data, await clientMeta()); revalidatePath("/app/team"); return { ok: true }; }
  catch (error) { return { ok: false, error: actionError(error, "팀원을 삭제하지 못했습니다") }; }
}

export async function revokeInviteAction(id: string): Promise<TeamResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "초대를 찾을 수 없습니다" };
  try { await teamDomain.revokeTeamInvite(session, parsed.data, await clientMeta()); revalidatePath("/app/team"); return { ok: true }; }
  catch (error) { return { ok: false, error: actionError(error, "초대를 취소하지 못했습니다") }; }
}

export async function revokeMemberSessionsAction(id: string): Promise<TeamResult> {
  const session = await requireOwner();
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success || parsed.data === session.accountId) return { ok: false, error: "대상 팀원을 확인해 주세요" };
  try {
    await teamDomain.revokeTeamSessions(session, parsed.data, await clientMeta());
    revalidatePath("/app/team");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: actionError(error, "세션을 종료하지 못했습니다") };
  }
}
