/**
 * 페어링 전에는 어느 부스인지 모른다. 코드/토큰 hash로 기기 한 행을 찾는 두 경우만
 * system 컨텍스트를 허용하고, 찾은 뒤의 모든 데이터는 withBooth(kiosk)로 읽는다.
 */
import "server-only";

import { withSystem, type Tx } from "@/lib/db/tx";

export const KIOSK_SYSTEM_EXCEPTIONS = ["pair", "resolve"] as const;
type KioskSystemException = (typeof KIOSK_SYSTEM_EXCEPTIONS)[number];

export function kioskSystem<T>(who: KioskSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
