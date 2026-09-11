import { and, asc, count, eq, gt, isNull, sql } from "drizzle-orm";
import { account, session, teamInvite } from "../schema";
import type { Tx } from "../tx";
import { ConflictError } from "../context";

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
