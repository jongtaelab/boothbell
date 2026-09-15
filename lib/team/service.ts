import "server-only";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { DomainError } from "@/lib/db/context";
import { account, booth, teamInvite } from "@/lib/db/schema";
import { writeAudit } from "@/lib/audit/write";
import type { ClientMeta } from "@/lib/auth/audit";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { isUniqueViolation } from "@/lib/auth/errors";
import { assumeAuthenticatedAccount } from "@/lib/auth/system";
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
      // 초대 링크는 그 이메일로만 보낸다. 링크를 열어 수락한 것이 주소 확인이므로 인증된 상태로 만든다.
      // (결정 S4 · 2026-09-15 — 수락 직후 /verify 로 다시 보내지 않는다) → docs/04-tenancy-security.md
      const [created] = await tx.insert(account).values({ boothId: invite.boothId, email: normalizedEmail, passwordHash, role: "staff", name, emailVerified: true }).returning({ id: account.id });
      if (!created) throw new DomainError("계정을 만들지 못했습니다.", { code: "ACCOUNT_CREATE_FAILED", status: 500 });
      await tx.update(teamInvite).set({ usedAt: sql`now()` }).where(and(eq(teamInvite.id, invite.id), isNull(teamInvite.usedAt)));
      const newSession = await createSession(tx, { boothId: invite.boothId, accountId: created.id, meta });
      // ★ 가입·로그인과 같은 순서다. system 문맥의 쓰기를 모두 끝낸 뒤 새 계정으로 문맥을 바꾸고
      //   감사 기록을 남긴다. system 문맥에서 actor=account 행을 넣으면 audit_insert 정책이 거부해
      //   트랜잭션 전체가 롤백된다 (2026-09-14 까지 초대 수락이 항상 실패한 원인).
      await assumeAuthenticatedAccount(tx, { boothId: invite.boothId, accountId: created.id });
      await writeAudit(tx, {
        actor: { type: "account", boothId: invite.boothId, accountId: created.id, role: "staff" },
        action: "team.invite_accepted", targetType: "account", targetId: created.id, meta,
      });
      return { ok: true as const, ...newSession };
    });
  } catch (e) {
    // 계정 이메일은 전체 부스에서 하나다. 다른 부스에 이미 있으면 로그인하도록 안내한다.
    if (isUniqueViolation(e, "account_email_uq")) {
      return { ok: false as const, error: "이미 가입된 이메일입니다. 로그인해 주세요." };
    }
    throw e;
  }
}
