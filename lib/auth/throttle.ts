/**
 * IP 기준 제한 — 04 §7.2 「계정을 잠그지 않는 이유」.
 *
 * "5회 실패 시 잠금" 은 공격자가 남의 계정을 잠그는 수단이 된다. 그래서
 *  - 로그인은 **IP 기준으로만** 제한한다. 이메일 기준 제한은 걸지 않는다
 *  - 넘으면 잠그지 않고 **기다리게** 한다 (지수 백오프)
 *
 * ⚠️ 축제장은 IP 를 나눠 쓴다 — 학교 와이파이·통신사 NAT 뒤에서 여러 부스가
 *    같은 IP 로 보인다. 그래서 일반 서비스보다 느슨하게 시작한다. 첫 축제 실측 후 조정 (04 §11).
 *
 * 서버리스라 메모리에 횟수를 둘 수 없다. 감사 로그를 센다 (audit_auth_ip_idx).
 * 이 파일은 트랜잭션을 **받기만** 한다. 스스로 열지 않는다.
 */
import { and, count, eq, gt, max, sql } from "drizzle-orm";
import { auditLog } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tx";
import { ipKey, type AuthAction, type ClientMeta } from "./audit";

export const LIMITS = {
  /** 15분에 20번 실패까지는 그냥 둔다. 그 뒤로는 실패마다 대기가 두 배 (최대 15분) */
  loginFailures: { windowMin: 15, free: 20, maxWaitSec: 15 * 60 },
  signUp:        { windowMin: 60, max: 20 },
  /** 가입 코드 요청 — 메일이 나가므로 완료된 가입보다 넉넉하되 상한을 둔다 (0017 · D-092) */
  signUpCode:    { windowMin: 60, max: 40 },
  resetPerIp:    { windowMin: 15, max: 10 },
  resetPerAccount: { windowMin: 60, max: 3 },
} as const;

const since = (minutes: number) => sql`now() - make_interval(mins => ${minutes})`;

async function countRecent(
  tx: Tx,
  action: AuthAction,
  windowMin: number,
  by: { ip: string } | { accountId: string },
) {
  const [row] = await tx
    .select({ n: count(), last: max(auditLog.createdAt) })
    .from(auditLog)
    .where(and(
      eq(auditLog.action, action),
      "ip" in by ? eq(auditLog.ip, by.ip) : eq(auditLog.targetId, by.accountId),
      gt(auditLog.createdAt, since(windowMin)),
    ));
  return { n: Number(row?.n ?? 0), last: row?.last ?? null };
}

/** 로그인 전에 부른다. 0 이면 통과, 아니면 기다려야 할 초. */
export async function loginRetryAfter(tx: Tx, meta: ClientMeta): Promise<number> {
  const { windowMin, free, maxWaitSec } = LIMITS.loginFailures;
  const { n, last } = await countRecent(tx, "auth.login_failed", windowMin, { ip: ipKey(meta) });
  if (n < free || !last) return 0;
  const waitSec = Math.min(2 ** (n - free), maxWaitSec);
  const elapsedSec = (Date.now() - new Date(last).getTime()) / 1000;
  return Math.max(0, Math.ceil(waitSec - elapsedSec));
}

export async function signUpBlocked(tx: Tx, meta: ClientMeta): Promise<boolean> {
  const { windowMin, max: limit } = LIMITS.signUp;
  return (await countRecent(tx, "auth.signup", windowMin, { ip: ipKey(meta) })).n >= limit;
}

/** 가입 코드 메일(요청 + 재발송) — 같은 IP 에서 나간 수를 합쳐 센다 */
export async function signUpCodeBlocked(tx: Tx, meta: ClientMeta): Promise<boolean> {
  const { windowMin, max: limit } = LIMITS.signUpCode;
  const requested = await countRecent(tx, "auth.signup_code_requested", windowMin, { ip: ipKey(meta) });
  const resent = await countRecent(tx, "auth.signup_code_resent", windowMin, { ip: ipKey(meta) });
  return requested.n + resent.n >= limit;
}

export async function resetBlockedByIp(tx: Tx, meta: ClientMeta): Promise<boolean> {
  const { windowMin, max: limit } = LIMITS.resetPerIp;
  return (await countRecent(tx, "auth.reset_requested", windowMin, { ip: ipKey(meta) })).n >= limit;
}

/** 한 사람 메일함에 재설정 메일을 퍼붓지 못하게 */
export async function resetBlockedForAccount(tx: Tx, accountId: string): Promise<boolean> {
  const { windowMin, max: limit } = LIMITS.resetPerAccount;
  return (await countRecent(tx, "auth.reset_requested", windowMin, { accountId })).n >= limit;
}
