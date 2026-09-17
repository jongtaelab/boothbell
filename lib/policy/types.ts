import type { ActorContext } from "@/lib/db/context";

export const CAPABILITIES = [
  "booth.read",
  "booth.settings.write",
  "booth.payment.write",
  "menu.read",
  "menu.write",
  "menu.archive",
  "device.read",
  "device.manage",
  "business-day.open",
  "business-day.close",
  "order.create",
  "order.read-own",
  "order.read-display",
  "order.read-operational",
  "order.read-report",
  "order.transition",
  "order.cancel-paid",
  "order.refund-complete",
  "contact.write-own",
  "contact.read",
  "contact.reveal",
  "report.export",
  "team.read",
  "team.manage",
  "session.read-own",
  "session.revoke-own",
  "account.withdraw",
  "subscription.read",
  "subscription.checkout",
  "subscription.process",
  "subscription.override",
  "audit.read",
  "booth.suspend",
  "notification.process",
  "retention.process",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export const ENTITLEMENT_STATUSES = [
  "scheduled",
  "active",
  "grace",
  "cancelled-valid",
  "pilot",
  "expired",
  "none",
] as const;

export type EntitlementStatus = (typeof ENTITLEMENT_STATUSES)[number];

export type AccessContext = {
  actor: ActorContext | { type: "guest" };
  boothStatus?: "setup" | "active" | "closed" | "suspended" | "deleting";
  entitlement?: EntitlementStatus;
  emailVerified?: boolean;
};

export const DENIAL_CODES = [
  "UNAUTHENTICATED",
  "EMAIL_UNVERIFIED",
  "FORBIDDEN",
  "READ_ONLY",
  "BOOTH_INACTIVE",
  "ENTITLEMENT_REQUIRED",
] as const;

export type DenialCode = (typeof DENIAL_CODES)[number];

export type Authorization =
  | { allowed: true }
  | { allowed: false; code: DenialCode; reason: string };
