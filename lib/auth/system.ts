/**
 * ★ 인증 경로의 격리 예외 — 이 파일 한 곳으로만 지난다.
 *
 * 로그인 시점에는 아직 어느 부스인지 모른다. 이메일로 계정을 찾아야 부스를 안다.
 * 그래서 인증은 system 컨텍스트(모든 부스의 account 를 볼 수 있음)로 시작할 수밖에 없다.
 * **여기서 실수하면 부스 격리가 통째로 무의미해진다.**
 *
 * 가두는 방법
 *  1. lib/auth/ 에서 withSystem 을 부르는 곳은 이 파일뿐이다
 *  2. 예외는 아래 일곱 함수뿐이다 — 이름을 타입으로 고정했다
 *     (2026-09-16 D-092: 가입 하나가 코드 요청·재발송·확인 셋으로 나뉘고, 링크 인증 둘이 빠졌다)
 *  3. 예외 구간은 필요한 값만 들고 나온다 (resolveSession 은 id·역할·상태만)
 *  4. tests/no-raw-db.test.ts 가 1·2 를 소스에서 강제한다
 *
 * 예외를 하나 더 만들어야 한다면 — 먼저 withBooth 로 안 되는 이유를 문서에 쓴다.
 * → in-progress/2026-09-10_인증_세션_기반/02_설계.md §4
 */
import "server-only";

import { sql } from "drizzle-orm";
import { withSystem, type Tx } from "@/lib/db/tx";

export const AUTH_EXCEPTIONS = [
  "requestSignUpCode",
  "resendSignUpCode",
  "confirmSignUp",
  "logIn",
  "resolveSession",
  "requestPasswordReset",
  "resetPassword",
] as const;

export type AuthException = (typeof AUTH_EXCEPTIONS)[number];

/** `who` 는 기록용이 아니라 **허가 목록**이다. 목록에 없는 이름은 컴파일되지 않는다. */
export function authSystem<T>(who: AuthException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}

/**
 * 가입·로그인·팀원 초대 수락(lib/team/service.ts) 성공 뒤에는 행위자가 확정된다. 성공 감사를 account로 남기기 직전에만
 * 같은 트랜잭션의 RLS 컨텍스트를 전환한다. 호출 뒤에는 다른 DB 작업을 하지 않는다.
 */
export async function assumeAuthenticatedAccount(
  tx: Tx,
  identity: { boothId: string; accountId: string },
): Promise<void> {
  await tx.execute(sql`SELECT set_config('app.actor_type', 'account', true)`);
  await tx.execute(sql`SELECT set_config('app.booth_id', ${identity.boothId}, true)`);
  await tx.execute(sql`SELECT set_config('app.account_id', ${identity.accountId}, true)`);
}
