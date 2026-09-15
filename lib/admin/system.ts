import "server-only";

import { withSystem, type Tx } from "@/lib/db/tx";

// No booth exists at login. These are the only administrator auth exceptions.
export const ADMIN_SYSTEM_EXCEPTIONS = ["loginCandidate", "authenticate", "resolveSession", "logout", "rotateRecovery"] as const;
type AdminSystemException = (typeof ADMIN_SYSTEM_EXCEPTIONS)[number];

export function adminSystem<T>(who: AdminSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
