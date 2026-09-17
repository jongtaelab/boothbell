import "server-only";

import { FESTIVAL_PLANS, festivalPlanByKey, type FestivalPlanKey } from "./plans";

/**
 * 플랜 → 그로블 결제창 매핑. **서버에만 둔다.**
 *
 * 공개 번들에 결제 URL·상품 ID 를 두지 않는다. 브라우저가 보내는 금액·상품 ID 는 어차피 믿지 않는다.
 * 금액의 정본은 `plans.ts` 의 가격(D-086)이다 — 화면과 검증이 서로 다른 숫자를 보지 않게 한 곳에서 읽는다.
 *
 * 값이 없으면 그 플랜은 **결제를 열지 않는다**(화면에서 "준비 중"). 그로블 상품 초안을 만든 뒤
 * 환경변수에 넣으면 그때부터 열린다. → 그로블 폴더 02 §6 · 03 0-4b
 *
 *   GROBLE_CHECKOUT_ONE_DAY_URL         결제창 주소 (https://…groble.im/…)
 *   GROBLE_CHECKOUT_ONE_DAY_CONTENT_ID  상품 식별자 (웹훅 대조용)
 *   GROBLE_CHECKOUT_ONE_DAY_OPTION_ID   옵션 식별자 (선택)
 *   GROBLE_CHECKOUT_ONE_DAY_MAX_COUPON_DISCOUNT  허용할 최대 쿠폰 할인액(원, 미설정=0)
 *   … FESTIVAL / FESTIVAL_LARGE 도 같은 규칙
 */
export type PlanCatalogEntry = {
  planKey: FestivalPlanKey;
  paymentUrl: string;
  contentId: string;
  optionId: string | null;
  expectedAmount: number;
  maxCouponDiscount: number;
  currency: "KRW";
};

/** 결제창 주소로 인정하는 곳. 오타·다른 사이트로 손님을 보내지 않는다. */
const ALLOWED_HOSTS = new Set(["groble.im", "www.groble.im"]);

const ENV_SUFFIX: Record<FestivalPlanKey, string> = {
  "one-day": "ONE_DAY",
  "festival": "FESTIVAL",
  "festival-large": "FESTIVAL_LARGE",
};

function read(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function readMaxCouponDiscount(name: string, expectedAmount: number): number | null {
  const raw = read(name);
  if (raw === null) return 0;
  if (!/^\d+$/.test(raw)) return null;
  const amount = Number(raw);
  return Number.isSafeInteger(amount) && amount <= expectedAmount ? amount : null;
}

export function isAllowedCheckoutUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** 매핑이 다 갖춰진 플랜만 돌려준다. 하나라도 비면 null — 결제를 열지 않는다. */
export function planCatalogEntry(planKey: string): PlanCatalogEntry | null {
  const plan = festivalPlanByKey(planKey);
  if (!plan) return null;
  const suffix = ENV_SUFFIX[plan.key];
  const paymentUrl = read(`GROBLE_CHECKOUT_${suffix}_URL`);
  const contentId = read(`GROBLE_CHECKOUT_${suffix}_CONTENT_ID`);
  const maxCouponDiscount = readMaxCouponDiscount(
    `GROBLE_CHECKOUT_${suffix}_MAX_COUPON_DISCOUNT`,
    plan.price,
  );
  if (!paymentUrl || !contentId || !isAllowedCheckoutUrl(paymentUrl) || maxCouponDiscount === null) return null;
  return {
    planKey: plan.key,
    paymentUrl,
    contentId,
    optionId: read(`GROBLE_CHECKOUT_${suffix}_OPTION_ID`),
    expectedAmount: plan.price,
    maxCouponDiscount,
    currency: "KRW",
  };
}

/** 지금 결제를 열 수 있는 플랜 목록. 화면이 "준비 중" 을 정할 때 쓴다. */
export function payablePlanKeys(): FestivalPlanKey[] {
  return FESTIVAL_PLANS.map((plan) => plan.key).filter((key) => planCatalogEntry(key) !== null);
}

/** 허용된 결제창 주소에 참조값만 덧붙인다. 다른 파라미터는 건드리지 않는다. */
export function checkoutUrlWithReference(entry: PlanCatalogEntry, reference: string): string {
  const url = new URL(entry.paymentUrl);
  url.searchParams.set("ref", reference);
  return url.toString();
}
