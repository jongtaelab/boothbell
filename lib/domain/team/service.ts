import "server-only";

import type { ClientMeta, ResolvedSession } from "@/lib/auth";
import { accountAccess, boothContext } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { ConflictError, DomainError } from "@/lib/db/context";
import { team } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { assertAuthorized } from "@/lib/policy";
import { makeInviteToken } from "@/lib/team";

function coarseDevice(userAgent: string | null): string {
  const ua = userAgent?.toLowerCase() ?? "";
  if (/iphone|ipad|android|mobile/.test(ua)) return "모바일·태블릿";
  if (/windows/.test(ua)) return "Windows";
  if (/macintosh|mac os/.test(ua)) return "Mac";
  if (/linux/.test(ua)) return "Linux";
  return "알 수 없는 기기";
}

export async function teamSessionSummaries(session: ResolvedSession) {
  assertAuthorized(accountAccess(session), "team.read");
  return withBooth(boothContext(session), async (tx) => {
    const rows = await team.listActiveSessions(tx);
    const grouped = new Map<string, { activeCount: number; device: string; lastSeenAt: Date }>();
    for (const row of rows) {
      const current = grouped.get(row.accountId);
      if (!current || row.lastSeenAt > current.lastSeenAt) {
        grouped.set(row.accountId, { activeCount: (current?.activeCount ?? 0) + 1, device: coarseDevice(row.userAgent), lastSeenAt: row.lastSeenAt });
      } else {
        current.activeCount += 1;
      }
    }
    return Object.fromEntries(grouped);
  });
}

export async function revokeTeamSessions(session: ResolvedSession, accountId: string, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "team.manage");
  if (accountId === session.accountId) throw new ConflictError("내 다른 기기는 내 계정 화면에서 로그아웃해 주세요.");
  return withBooth(boothContext(session), async (tx) => {
    const count = await team.revokeAccountSessions(tx, accountId);
    await writeAudit(tx, {
      actor: boothContext(session), action: "team.sessions_revoked", targetType: "account", targetId: accountId,
      after: { revokedSessionCount: count }, meta,
    });
    return count;
  });
}

export async function ownSessionSummary(session: ResolvedSession) {
  assertAuthorized(accountAccess(session), "session.read-own");
  return withBooth(boothContext(session), async (tx) => {
    const rows = await team.listActiveSessions(tx, session.accountId);
    const latest = rows.reduce<typeof rows[number] | null>((found, row) => !found || row.lastSeenAt > found.lastSeenAt ? row : found, null);
    return { activeCount: rows.length, device: coarseDevice(latest?.userAgent ?? null), lastSeenAt: latest?.lastSeenAt ?? null };
  });
}

export async function revokeOwnOtherSessions(session: ResolvedSession, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "session.revoke-own");
  return withBooth(boothContext(session), async (tx) => {
    const count = await team.revokeAccountSessions(tx, session.accountId, session.sessionId);
    await writeAudit(tx, {
      actor: boothContext(session), action: "team.sessions_revoked", targetType: "account", targetId: session.accountId,
      after: { revokedSessionCount: count, keptCurrentSession: true }, meta,
    });
    return count;
  });
}

export async function inviteTeamMember(session: ResolvedSession, email: string, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "team.manage");
  const { token, tokenHash } = makeInviteToken();
  const row = await withBooth(boothContext(session), async (tx) => {
    const created = await team.createInvite(tx, {
      email, tokenHash, createdBy: session.accountId, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    if (!created) throw new DomainError("초대를 만들지 못했습니다.", { code: "INVITE_CREATE_FAILED", status: 500 });
    await writeAudit(tx, {
      actor: boothContext(session), action: "team.invited", targetType: "team_invite", targetId: created.id,
      after: { inviteCreated: true }, meta,
    });
    return created;
  });
  return { ...row, token };
}

export async function changeTeamRole(session: ResolvedSession, id: string, role: "owner" | "staff", meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "team.manage");
  return withBooth(boothContext(session), async (tx) => {
    if (id === session.accountId && role === "staff") throw new ConflictError("내 주인 권한은 다른 주인이 변경해야 합니다.");
    const beforeRole = await team.getRoleForUpdate(tx, id);
    const row = await team.changeRole(tx, id, role);
    await writeAudit(tx, {
      actor: boothContext(session), action: "team.role_changed", targetType: "account", targetId: id,
      before: { role: beforeRole }, after: { role, sessionsRevoked: true }, meta,
    });
    return row;
  });
}

export async function removeTeamMember(session: ResolvedSession, id: string, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "team.manage");
  if (id === session.accountId) throw new ConflictError("내 계정은 내 계정 화면에서 탈퇴해 주세요.");
  return withBooth(boothContext(session), async (tx) => {
    const beforeRole = await team.getRoleForUpdate(tx, id);
    const row = await team.removeAccount(tx, id);
    await writeAudit(tx, {
      actor: boothContext(session), action: "team.removed", targetType: "account", targetId: id,
      before: { removed: false, role: beforeRole }, after: { removed: true }, meta,
    });
    return row;
  });
}

export async function revokeTeamInvite(session: ResolvedSession, id: string, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "team.manage");
  return withBooth(boothContext(session), async (tx) => {
    const row = await team.revokeInvite(tx, id);
    if (!row) throw new ConflictError("초대를 찾을 수 없습니다.");
    await writeAudit(tx, {
      actor: boothContext(session), action: "team.invite_revoked", targetType: "team_invite", targetId: id,
      before: { revoked: false }, after: { revoked: true }, meta,
    });
    return row;
  });
}
