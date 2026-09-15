import "server-only";

import { withSystem, type Tx } from "@/lib/db/tx";

export const NOTIFICATION_SYSTEM_EXCEPTIONS = ["claim", "finish"] as const;
type NotificationSystemException = (typeof NOTIFICATION_SYSTEM_EXCEPTIONS)[number];
export function notificationSystem<T>(who: NotificationSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
