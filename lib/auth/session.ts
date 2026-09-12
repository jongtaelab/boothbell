/**
 * 세션 — 발급 · 조회 · 끊기.
 *
 * DB 테이블에 둔다. 서명 쿠키(JWT)로는 **발급한 세션을 만료 전에 끊을 수 없다.**
 * 04 §5.1 은 비밀번호 변경·팀원 삭제·역할 강등·부스 정지 때 즉시 끊으라고 한다.
 *
 *   요청 → 쿠키 토큰 → resolveSession (예외 ①, system) → boothId·accountId·role
 *        → 이후 전부 withBooth — RLS 가 booth_id 를 강제한다
 */
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { account, booth, session } from "@/lib/db/schema";
import { withBooth, type Tx } from "@/lib/db/tx";
import { writeAuthAudit, type ClientMeta } from "./audit";
import { authSystem } from "./system";
import { hashToken, isTokenShape, newToken } from "./token";
import { entitlementForBooth } from "@/lib/subscription";
import type { EntitlementStatus } from "@/lib/policy";

export const SESSION_DAYS = 30;
/** 폴링마다 쓰기가 생기지 않게 5분에 한 번만 갱신한다 */
const TOUCH_AFTER_MS = 5 * 60 * 1000;

export type ResolvedSession = {
  sessionId: string;
  boothId: string;
  accountId: string;
  role: "owner" | "staff";
  emailVerified: boolean;
  boothStatus: "setup" | "active" | "closed" | "suspended" | "deleting";
  entitlement: EntitlementStatus;
};

/** 로그인·가입 트랜잭션 안에서 부른다 (system). 쿠키에 넣을 원문을 돌려준다. */
export async function createSession(
  tx: Tx,
  input: { boothId: string; accountId: string; meta: ClientMeta },
): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await tx.insert(session).values({
    boothId: input.boothId,
    accountId: input.accountId,
    tokenHash: hashToken(token),
    expiresAt,
    ip: input.meta.ip,
    userAgent: input.meta.userAgent?.slice(0, 300) ?? null,
  });
  return { token, expiresAt };
}

/**
 * ★ 예외 ① — 쿠키의 토큰으로 세션을 찾는다.
 *
 * 들고 나오는 것은 ResolvedSession 다섯 칸뿐이다. 다른 부스의 데이터를
 * 실수로 들고 나오지 않도록 select 를 여기서 좁힌다.
 */
export async function resolveSession(token: unknown): Promise<ResolvedSession | null> {
  if (!isTokenShape(token)) return null;
  const tokenHash = hashToken(token);

  return authSystem("resolveSession", async (tx) => {
    const [row] = await tx
      .select({
        sessionId: session.id,
        boothId: session.boothId,
        accountId: session.accountId,
        lastSeenAt: session.lastSeenAt,
        role: account.role,
        emailVerified: account.emailVerified,
        accountBoothId: account.boothId,
        boothStatus: booth.status,
        deletionRequestedAt: account.deletionRequestedAt,
      })
      .from(session)
      .innerJoin(account, eq(account.id, session.accountId))
      .innerJoin(booth, eq(booth.id, session.boothId))
      .where(and(
        eq(session.tokenHash, tokenHash),
        isNull(session.revokedAt),
        gt(session.expiresAt, sql`now()`),
      ))
      .limit(1);

    if (!row) return null;
    // 지금은 1계정 = 1부스다. 세션의 부스와 계정의 부스가 다르면 믿지 않는다.
    // (여러 부스로 넘어가면 이 줄이 booth_member 조회로 바뀐다)
    if (row.accountBoothId !== row.boothId) return null;
    if (row.deletionRequestedAt || row.boothStatus === "deleting") return null;
    // 04 §3 — suspended 는 staff 를 막고 owner 는 자기 데이터를 회수하러 들어올 수 있다
    if (row.boothStatus === "suspended" && row.role !== "owner") return null;
    const entitlement = await entitlementForBooth(tx, row.boothId);

    if (Date.now() - new Date(row.lastSeenAt).getTime() > TOUCH_AFTER_MS) {
      await tx.update(session).set({ lastSeenAt: sql`now()` }).where(eq(session.id, row.sessionId));
    }

    return {
      sessionId: row.sessionId,
      boothId: row.boothId,
      accountId: row.accountId,
      role: row.role,
      emailVerified: row.emailVerified,
      boothStatus: row.boothStatus,
      entitlement,
    };
  });
}

/** 로그아웃 — 로그인한 본인의 컨텍스트(withBooth)로 끊는다. 예외가 아니다. */
export async function revokeSession(s: ResolvedSession, meta: ClientMeta): Promise<void> {
  await withBooth(
    { type: "account", boothId: s.boothId, accountId: s.accountId, role: s.role },
    async (tx) => {
      await tx.update(session).set({ revokedAt: sql`now()` })
        .where(and(eq(session.id, s.sessionId), isNull(session.revokedAt)));
      await writeAuthAudit(tx, {
        action: "auth.logout", meta, boothId: s.boothId, accountId: s.accountId, byAccount: true,
      });
    },
  );
}

/** 비밀번호 재설정 등 — 그 계정의 살아 있는 세션을 전부 끊는다. 부른 쪽 트랜잭션 안에서. */
export async function revokeAllForAccount(tx: Tx, accountId: string): Promise<number> {
  const rows = await tx.update(session).set({ revokedAt: sql`now()` })
    .where(and(eq(session.accountId, accountId), isNull(session.revokedAt)))
    .returning({ id: session.id });
  return rows.length;
}
