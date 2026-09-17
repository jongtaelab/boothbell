import type { EntitlementStatus } from "@/lib/policy";

export type EntitlementSource = {
  isDemo: boolean;
  demoExpiresAt: Date | null;
  subscription: {
    status: "active" | "grace" | "expired" | "cancelled";
    periodStart: Date;
    periodEnd: Date;
    graceUntil: Date | null;
  } | null;
};

/** subscription/pilot 기간을 모든 요청에서 같은 의미로 해석한다. */
export function resolveEntitlement(source: EntitlementSource, now = new Date()): EntitlementStatus {
  const time = now.getTime();
  if (source.isDemo && source.demoExpiresAt && source.demoExpiresAt.getTime() > time) return "pilot";

  const sub = source.subscription;
  if (!sub) return "none";
  if (sub.periodStart.getTime() > time && (sub.status === "active" || sub.status === "cancelled")) {
    return "scheduled";
  }
  if (sub.status === "cancelled") return sub.periodEnd.getTime() > time ? "cancelled-valid" : "expired";
  if (sub.status === "grace") {
    return sub.graceUntil && sub.graceUntil.getTime() > time ? "grace" : "expired";
  }
  if (sub.status === "active") {
    if (sub.periodEnd.getTime() > time) return "active";
    return sub.graceUntil && sub.graceUntil.getTime() > time ? "grace" : "expired";
  }
  return "expired";
}
