import "server-only";

import { withSystem, type Tx } from "@/lib/db/tx";

// No booth exists at login. These are the only administrator auth exceptions.
// startLogin · finishLogin 은 2026-09-16 이메일 코드 전환(D-091)에서 authenticate 를 둘로 나눈 것이다.
// 1단계와 2단계 사이에도 로그인 전이라 부스·관리자 문맥이 없다 → 04-tenancy-security §5.3
export const ADMIN_SYSTEM_EXCEPTIONS = ["loginCandidate", "startLogin", "finishLogin", "resolveSession", "logout", "rotateRecovery", "changePassword"] as const;
type AdminSystemException = (typeof ADMIN_SYSTEM_EXCEPTIONS)[number];

export function adminSystem<T>(who: AdminSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
