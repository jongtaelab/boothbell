import { and, asc, count, eq, gt, isNull, sql } from "drizzle-orm";
import { account, session, teamInvite } from "../schema";
import type { Tx } from "../tx";
import { ConflictError } from "../context";

export async function getRoleForUpdate(tx: Tx, id: string) {
  const [row] = await tx.select({ role: account.role }).from(account).where(eq(account.id, id)).for("update").limit(1);
  if (!row) throw new ConflictError("팀원을 찾을 수 없습니다.");
  return row.role;
}

export async function listAccounts(tx: Tx) {
  return tx.select({ id: account.id, email: account.email, name: account.name, role: account.role, lastLoginAt: account.lastLoginAt, createdAt: account.createdAt })
    .from(account).orderBy(asc(account.createdAt));
}

export async function getCurrentAccount(tx: Tx) {
  const [row] = await tx.select({ id: account.id, email: account.email, name: account.name, role: account.role })
    .from(account)
    .where(eq(account.id, sql`nullif(current_setting('app.account_id', true), '')::uuid`))
    .limit(1);
  return row ?? null;
}

export async function countOwners(tx: Tx): Promise<number> {
  return ownerCount(tx);
}

export async function listActiveInvites(tx: Tx) {
  return tx.select({ id: teamInvite.id, email: teamInvite.email, expiresAt: teamInvite.expiresAt, createdAt: teamInvite.createdAt })
    .from(teamInvite).where(and(isNull(teamInvite.usedAt), gt(teamInvite.expiresAt, sql`now()`))).orderBy(asc(teamInvite.createdAt));
}

export async function createInvite(tx: Tx, values: { email: string; tokenHash: string; createdBy: string; expiresAt: Date }) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:invite:' || current_setting('app.booth_id', true) || ':' || ${values.email}, 0))`);
  const [member] = await tx.select({ id: account.id }).from(account).where(eq(account.email, values.email)).limit(1);
  if (member) throw new ConflictError("이미 이 부스의 팀원입니다.");
  const [pending] = await tx.select({ id: teamInvite.id }).from(teamInvite).where(and(
    eq(teamInvite.email, values.email), isNull(teamInvite.usedAt), gt(teamInvite.expiresAt, sql`now()`),
  )).limit(1);
  if (pending) throw new ConflictError("이미 유효한 초대가 있습니다. 기존 링크를 사용하거나 취소해 주세요.");
  const [row] = await tx.insert(teamInvite).values({ boothId: sql`current_setting('app.booth_id', true)::uuid`, ...values }).returning({ id: teamInvite.id });
  return row ?? null;
}

async function ownerCount(tx: Tx) {
  const [row] = await tx.select({ n: count() }).from(account).where(eq(account.role, "owner"));
  return Number(row?.n ?? 0);
}

export async function changeRole(tx: Tx, id: string, role: "owner" | "staff") {
  const [target] = await tx.select({ role: account.role }).from(account).where(eq(account.id, id)).limit(1);
  if (!target) throw new ConflictError("팀원을 찾을 수 없습니다.");
  if (target.role === "owner" && role === "staff" && await ownerCount(tx) <= 1) throw new ConflictError("주인은 한 명 이상 남아 있어야 합니다.");
  const [row] = await tx.update(account).set({ role }).where(eq(account.id, id)).returning({ id: account.id });
  await tx.update(session).set({ revokedAt: sql`now()` }).where(and(eq(session.accountId, id), isNull(session.revokedAt)));
  return row ?? null;
}

export async function removeAccount(tx: Tx, id: string) {
  const [target] = await tx.select({ role: account.role }).from(account).where(eq(account.id, id)).limit(1);
  if (!target) throw new ConflictError("팀원을 찾을 수 없습니다.");
  if (target.role === "owner" && await ownerCount(tx) <= 1) throw new ConflictError("마지막 주인은 삭제할 수 없습니다.");
  const [row] = await tx.delete(account).where(eq(account.id, id)).returning({ id: account.id });
  return row ?? null;
}

export async function revokeInvite(tx: Tx, id: string) {
  const [row] = await tx.delete(teamInvite).where(and(eq(teamInvite.id, id), isNull(teamInvite.usedAt))).returning({ id: teamInvite.id });
  return row ?? null;
}

/** 서비스 계층이 기기 유형으로 축약하기 전의 활성 세션. IP와 토큰은 선택하지 않는다. */
export async function listActiveSessions(tx: Tx, accountId?: string) {
  return tx.select({
    id: session.id,
    accountId: session.accountId,
    userAgent: session.userAgent,
    lastSeenAt: session.lastSeenAt,
    createdAt: session.createdAt,
  }).from(session).where(and(
    isNull(session.revokedAt),
    gt(session.expiresAt, sql`now()`),
    accountId ? eq(session.accountId, accountId) : sql`true`,
  )).orderBy(asc(session.accountId), asc(session.createdAt));
}

export async function revokeAccountSessions(tx: Tx, accountId: string, exceptSessionId?: string) {
  const rows = await tx.update(session).set({ revokedAt: sql`now()` }).where(and(
    eq(session.accountId, accountId),
    isNull(session.revokedAt),
    exceptSessionId ? sql`${session.id} <> ${exceptSessionId}::uuid` : sql`true`,
  )).returning({ id: session.id });
  return rows.length;
}
