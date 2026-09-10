import { booth } from "../schema";
import type { Tx } from "../tx";

/** 로그인한 부스의 이름·상태 — withBooth 안에서. RLS 가 자기 부스 한 행만 돌려준다 */
export async function current(tx: Tx) {
  const [row] = await tx.select({ name: booth.name, status: booth.status }).from(booth).limit(1);
  return row ?? null;
}
