export const FESTIVAL_PLANS = [
  {
    key: "festival-1-day",
    name: "축제 1일권",
    days: 1,
    description: "하루 동안 운영하는 부스",
  },
  {
    key: "festival-2-day",
    name: "축제 2일권",
    days: 2,
    description: "이틀 동안 이어지는 축제 부스",
  },
  {
    key: "festival-3-day",
    name: "축제 3일권",
    days: 3,
    description: "사흘 동안 운영하는 축제 부스",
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

export function festivalPlanByKey(value: unknown): FestivalPlan | null {
  return FESTIVAL_PLANS.find((plan) => plan.key === value) ?? null;
}
