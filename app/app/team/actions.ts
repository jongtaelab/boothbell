"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { boothContext, requireOwner } from "@/lib/auth";
import { team } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { makeInviteToken } from "@/lib/team";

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
  const { token, tokenHash } = makeInviteToken();
  await withBooth(boothContext(session), (tx) => team.createInvite(tx, { email: parsed.data, tokenHash, createdBy: session.accountId, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) }));
  revalidatePath("/app/team");
  return { ok: true, token };
}

export async function changeRoleAction(id: string, role: string): Promise<TeamResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.object({ id: z.string().uuid(), role: z.enum(["owner", "staff"]) }).safeParse({ id, role });
  if (!parsed.success) return { ok: false, error: "팀원 정보를 확인해 주세요" };
  try { await withBooth(boothContext(session), (tx) => team.changeRole(tx, parsed.data.id, parsed.data.role)); revalidatePath("/app/team"); return { ok: true }; }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : "역할을 바꾸지 못했습니다" }; }
}

export async function removeAccountAction(id: string): Promise<TeamResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success || parsed.data === session.accountId) return { ok: false, error: "내 계정은 내 계정 화면에서 탈퇴해 주세요" };
  try { await withBooth(boothContext(session), (tx) => team.removeAccount(tx, parsed.data)); revalidatePath("/app/team"); return { ok: true }; }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : "팀원을 삭제하지 못했습니다" }; }
}

export async function revokeInviteAction(id: string): Promise<TeamResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "초대를 찾을 수 없습니다" };
  await withBooth(boothContext(session), (tx) => team.revokeInvite(tx, parsed.data)); revalidatePath("/app/team"); return { ok: true };
}
