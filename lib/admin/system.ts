import { withSystem, type Tx } from "@/lib/db/tx";

export const ADMIN_SYSTEM_EXCEPTIONS = ["loginRate", "loginAudit"] as const;
type AdminSystemException = (typeof ADMIN_SYSTEM_EXCEPTIONS)[number];

export function adminSystem<T>(who: AdminSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
