import { FESTIVAL_PLANS, festivalPlanByKey, type FestivalPlanKey } from "@/lib/billing/plans";
import type { EntitlementStatus } from "@/lib/policy";

export type DeviceMode = "order" | "display";
export type DeviceLimits = Readonly<Record<DeviceMode, number>>;
export type DeviceLimitSource = FestivalPlanKey | "setup" | "pilot" | "support" | "unknown";

export type DeviceLimitPolicy = {
  limits: DeviceLimits;
  source: DeviceLimitSource;
  label: string;
  warning: string | null;
};

const BASE_PLAN = FESTIVAL_PLANS[0];
const LARGE_PLAN = FESTIVAL_PLANS[2];
const PLAN_ENTITLEMENTS = new Set<EntitlementStatus>([
  "active",
  "grace",
  "cancelled-valid",
  "scheduled",
]);

function planPolicy(key: FestivalPlanKey): DeviceLimitPolicy {
  const plan = festivalPlanByKey(key)!;
  return { limits: plan.devices, source: key, label: plan.name, warning: null };
}

/** 최근 이용권 상태와 plan key를 기기 한도로 바꾸는 단일 정본이다. */
export function deviceLimitsFor(input: {
  entitlement: EntitlementStatus;
  plan: string | null;
}): DeviceLimitPolicy {
  if (input.entitlement === "pilot") {
    return { limits: BASE_PLAN.devices, source: "pilot", label: "체험 부스 기본 한도", warning: null };
  }

  if (PLAN_ENTITLEMENTS.has(input.entitlement)) {
    const plan = festivalPlanByKey(input.plan);
    if (plan) return planPolicy(plan.key);
    if (input.plan === "support") {
      return { limits: LARGE_PLAN.devices, source: "support", label: "관리자 지원 이용권", warning: null };
    }
    return {
      limits: BASE_PLAN.devices,
      source: "unknown",
      label: "기본 안전 한도",
      warning: "이용권 정보를 확인하지 못해 1일권 기기 한도를 적용하고 있어요. 지원팀에 문의해 주세요.",
    };
  }

  return {
    limits: BASE_PLAN.devices,
    source: "setup",
    label: "구매 전 기본 한도",
    warning: null,
  };
}

export function deviceModeLabel(mode: DeviceMode): string {
  return mode === "order" ? "손님 주문 태블릿" : "주문 현황판";
}

export function deviceLimitMessage(mode: DeviceMode, limit: number): string {
  const subject = mode === "order" ? "손님 주문 태블릿은" : "주문 현황판은";
  return `${subject} ${limit}대까지 연결할 수 있어요. 기존 기기를 해제하거나 이용권을 확인해 주세요.`;
}
