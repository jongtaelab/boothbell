/**
 * 인증 감사 기록 — 04 §9.1 「로그인」.
 *
 * 이 기록이 IP 기준 로그인 제한의 원천이기도 하다 (throttle.ts).
 * system 은 action 이 'auth.' 로 시작하는 행만 읽을 수 있다 (audit_system_auth_read).
 *
 * ★ 비밀번호·토큰·입력한 이메일은 before/after 에도 넣지 않는다 (04 §9.2).
 *   없는 이메일로 실패한 기록은 booth_id·target 이 비어 있다 — 그걸로 충분하다.
 */
import { auditLog } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tx";

export type AuthAction =
  | "auth.signup"
  | "auth.login"
  | "auth.login_failed"
  | "auth.logout"
  | "auth.reset_requested"
  | "auth.password_reset"
  | "auth.email_verification_requested"
  | "auth.email_verified"
  /** 가입 코드 요청 (0017 · D-092). 가입 전이라 계정·부스가 없다 — IP 만 남는다 */
  | "auth.signup_code_requested"
  | "auth.signup_code_resent"
  /** 예전 방식의 인증 안 된 owner 부스를 같은 이메일 재가입이 대체했다 */
  | "auth.signup_replaced_unverified"
  /** 비밀번호는 맞았지만 이메일 인증이 안 된 계정 — 세션을 만들지 않는다. 실패 횟수 제한에는 넣지 않는다 */
  | "auth.login_unverified";

export type ClientMeta = { ip: string | null; userAgent: string | null };

/** IP 를 모르면 한 통으로 센다 — 헤더를 떼서 제한을 피하지 못하게 */
export const ipKey = (meta: ClientMeta) => meta.ip ?? "unknown";

export async function writeAuthAudit(
  tx: Tx,
  entry: {
    action: AuthAction;
    meta: ClientMeta;
    boothId?: string | null;
    accountId?: string | null;
    /** 로그인에 성공한 계정 본인이 한 일이면 true. 아니면 system 이 기록한다 */
    byAccount?: boolean;
  },
): Promise<void> {
  await tx.insert(auditLog).values({
    boothId: entry.boothId ?? null,
    actorType: entry.byAccount ? "account" : "system",
    actorId: entry.byAccount ? (entry.accountId ?? null) : null,
    action: entry.action,
    targetType: entry.accountId ? "account" : null,
    targetId: entry.accountId ?? null,
    ip: ipKey(entry.meta),
    userAgent: entry.meta.userAgent?.slice(0, 300) ?? null,
  });
}
