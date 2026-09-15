/**
 * 1차 판매 플랜 — D-086 · 03-pricing §3.
 * 가격은 VAT 포함 최종 결제 금액이다. 기기 대수는 표시용이며 서버 검사는 기기 제한 작업에서 한다.
 */
export const FESTIVAL_PLANS = [
  {
    key: "one-day",
    name: "1일권",
    days: 1,
    description: "하루만 여는 부스",
    devices: { order: 2, display: 1 },
    price: 9_900,
    featured: false,
  },
  {
    key: "festival",
    name: "축제권",
    days: 3,
    description: "2~3일 축제에 맞춘 이용권",
    devices: { order: 3, display: 2 },
    price: 19_900,
    featured: true,
  },
  {
    key: "festival-large",
    name: "대형 축제권",
    days: 5,
    description: "줄이 긴 부스 · 리허설이 있는 긴 행사",
    devices: { order: 6, display: 3 },
    price: 34_900,
    featured: false,
  },
] as const;

export type FestivalPlan = (typeof FESTIVAL_PLANS)[number];
export type FestivalPlanKey = FestivalPlan["key"];

export const PLAN_COMMON_FEATURES = [
  "메뉴 관리",
  "주문 접수",
  "입금 확인",
  "조리 현황",
  "대기번호 호출",
  "마감과 매출 기록",
] as const;

const BASE_PLAN = FESTIVAL_PLANS[0];
const WON = new Intl.NumberFormat("ko-KR");

export function festivalPlanByKey(value: unknown): FestivalPlan | null {
  return FESTIVAL_PLANS.find((plan) => plan.key === value) ?? null;
}

/** 1일권 × 일수. 1일권 자신은 비교가가 없다. 따로 고정값을 두지 않는다(03 §3). */
export function comparePrice(plan: FestivalPlan): number | null {
  if (plan.key === BASE_PLAN.key) return null;
  return BASE_PLAN.price * plan.days;
}

/**
 * 절약률 — 03 §3 표기 규칙: 소수 첫째 자리에서 반올림한 값을 내림한다.
 * 축제권 32.997% → 33.0% → 33, 대형 29.495% → 29.5% → 29 (30으로 올리지 않는다).
 */
export function savingsRate(plan: FestivalPlan): number | null {
  const compare = comparePrice(plan);
  if (compare === null || compare <= plan.price) return null;
  const oneDecimal = Math.round(((compare - plan.price) * 1000) / compare) / 10;
  return Math.floor(oneDecimal);
}

export function formatWon(amount: number): string {
  return `${WON.format(amount)}원`;
}

export function planPeriodLabel(plan: FestivalPlan): string {
  return plan.days === 1 ? "시작일 0시 ~ 다음 날 6시" : `최대 ${plan.days}일 · 시작일 0시 ~ 마지막 날 다음 날 6시`;
}

export function planDevicesLabel(plan: FestivalPlan): string {
  return `주문 태블릿 ${plan.devices.order}대 · 주문 현황판 ${plan.devices.display}대`;
}
