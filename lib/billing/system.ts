import "server-only";

import { withSystem, type Tx } from "@/lib/db/tx";

/**
 * 결제 격리 예외 — **여기 적힌 것만** system 문맥으로 DB 를 쓴다.
 *
 * 왜 예외가 필요한가: 웹훅은 그로블이 부른다. 로그인도, 부스 문맥도 없다.
 * 어느 부스인지는 저장된 참조값(해시)·merchantUid 로 **처리 단계에서** 판단한다.
 * 수신 단계는 부스를 모른 채 저장만 한다. → 04-tenancy-security §5.3 · 그로블 폴더 02 §8
 *
 * 목록에 없는 이름은 컴파일되지 않는다. 늘리려면 먼저 문서에 이유를 쓴다.
 */
export const BILLING_SYSTEM_EXCEPTIONS = [
  "receiveWebhook",
  "processEvent",
] as const;

export type BillingSystemException = (typeof BILLING_SYSTEM_EXCEPTIONS)[number];

export function billingSystem<T>(who: BillingSystemException, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void who;
  return withSystem(fn);
}
