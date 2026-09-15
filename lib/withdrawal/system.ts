/** 탈퇴 만료 처리·복구는 세션이 이미 끊긴 뒤 실행되므로 이 관문만 system을 쓴다. */
import "server-only";

import { withSystem, type Tx } from "@/lib/db/tx";

export const WITHDRAWAL_SYSTEM_EXCEPTIONS = ["processDue", "restore"] as const;
type WithdrawalSystemException = (typeof WITHDRAWAL_SYSTEM_EXCEPTIONS)[number];

export function withdrawalSystem<T>(who: WithdrawalSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
