import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { account, auditLog, booth, teamInvite } from "@/lib/db/schema";
import type { ClientMeta } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { email as emailSchema, newPassword } from "@/lib/auth/validate";
import { hashToken, isTokenShape, newToken } from "@/lib/auth/token";
import { teamSystem } from "./system";

export type InviteInfo = { boothName: string; email: string };

export function makeInviteToken() {
  const token = newToken();
  return { token, tokenHash: hashToken(token) };
}

export async function resolveInvite(token: unknown): Promise<InviteInfo | null> {
  if (!isTokenShape(token)) return null;
  return teamSystem("resolveInvite", async (tx) => {
    const [row] = await tx.select({ boothName: booth.name, email: teamInvite.email }).from(teamInvite)
      .innerJoin(booth, eq(booth.id, teamInvite.boothId))
      .where(and(eq(teamInvite.tokenHash, hashToken(token)), isNull(teamInvite.usedAt), gt(teamInvite.expiresAt, sql`now()`))).limit(1);
    return row ?? null;
  });
}

export async function acceptInvite(raw: unknown, meta: ClientMeta) {
  const parsed = newPassword.safeParse(typeof raw === "object" && raw ? (raw as { password?: unknown }).password : undefined);
  const token = typeof raw === "object" && raw ? (raw as { token?: unknown }).token : undefined;
  const name = typeof raw === "object" && raw && typeof (raw as { name?: unknown }).name === "string" ? (raw as { name: string }).name.trim().slice(0, 40) : "";
  if (!parsed.success || !isTokenShape(token) || !name) return { ok: false as const, error: parsed.success ? "이름과 초대 링크를 확인해 주세요" : parsed.error.issues[0]?.message ?? "비밀번호를 확인해 주세요" };
  const passwordHash = await hashPassword(parsed.data);
  try {
    return await teamSystem("acceptInvite", async (tx) => {
      const [invite] = await tx.select().from(teamInvite).where(and(eq(teamInvite.tokenHash, hashToken(token)), isNull(teamInvite.usedAt), gt(teamInvite.expiresAt, sql`now()`))).limit(1);
      if (!invite) return { ok: false as const, error: "초대 링크가 만료됐거나 이미 사용됐습니다" };
      const normalizedEmail = emailSchema.parse(invite.email);
      const [created] = await tx.insert(account).values({ boothId: invite.boothId, email: normalizedEmail, passwordHash, role: "staff", name }).returning({ id: account.id });
      if (!created) throw new Error("계정을 만들지 못했습니다.");
      await tx.update(teamInvite).set({ usedAt: sql`now()` }).where(and(eq(teamInvite.id, invite.id), isNull(teamInvite.usedAt)));
      const newSession = await createSession(tx, { boothId: invite.boothId, accountId: created.id, meta });
      await tx.insert(auditLog).values({ boothId: invite.boothId, actorType: "account", actorId: created.id, action: "team.invite_accepted", targetType: "account", targetId: created.id, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) ?? null });
      return { ok: true as const, ...newSession };
    });
  } catch {
    return { ok: false as const, error: "이미 가입된 이메일이거나 사용할 수 없는 초대입니다" };
  }
}
