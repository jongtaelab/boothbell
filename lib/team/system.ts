import "server-only";

import { withSystem, type Tx } from "@/lib/db/tx";

export const TEAM_SYSTEM_EXCEPTIONS = ["resolveInvite", "acceptInvite"] as const;
type TeamSystemException = (typeof TEAM_SYSTEM_EXCEPTIONS)[number];

export function teamSystem<T>(who: TeamSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
