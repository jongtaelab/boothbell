import { DomainError } from "@/lib/db/context";
import { SHARED_REVIEW_LOCKED, SHARED_REVIEW_REASON, isSharedReviewBooth } from "./shared-review";
import type { AccessContext, Authorization, Capability } from "./types";

const STAFF = new Set<Capability>([
  "booth.read",
  "menu.read",
  "menu.write",
  "business-day.open",
  "business-day.close",
  "order.read-operational",
  "order.transition",
  "order.cancel-paid",
  "order.refund-complete",
  "contact.read",
  "session.read-own",
  "session.revoke-own",
  // 자기 계정 탈퇴 요청. 쓰기 목록(MUTATIONS)에 넣지 않는다 —
  // 정지·종료·이용 기간 만료 부스의 사용자도 떠날 수 있어야 한다. 부스 삭제 가능 여부는 탈퇴 서비스가 따로 막는다.
  "account.withdraw",
]);

const OWNER = new Set<Capability>([
  ...STAFF,
  "booth.settings.write",
  "booth.payment.write",
  "menu.archive",
  "device.read",
  "device.manage",
  "order.read-report",
  "report.export",
  "team.read",
  "team.manage",
  "session.revoke-own",
  "subscription.read",
  "subscription.checkout",
]);

const ORDER_KIOSK = new Set<Capability>([
  "booth.read",
  "menu.read",
  "order.create",
  "order.read-own",
  "contact.write-own",
]);

const DISPLAY_KIOSK = new Set<Capability>(["order.read-display"]);

const SUPERADMIN = new Set<Capability>([
  "booth.read",
  "order.read-operational",
  "order.read-report",
  "contact.reveal",
  "subscription.read",
  "subscription.override",
  "audit.read",
  "booth.suspend",
]);

const SYSTEM = new Set<Capability>([
  "subscription.process",
  "notification.process",
  "retention.process",
]);

const MUTATIONS = new Set<Capability>([
  "booth.settings.write",
  "booth.payment.write",
  "menu.write",
  "menu.archive",
  "device.manage",
  "business-day.open",
  "business-day.close",
  "order.create",
  "order.transition",
  "order.cancel-paid",
  "order.refund-complete",
  "contact.write-own",
  "team.manage",
  "subscription.checkout",
  "subscription.process",
  "subscription.override",
  "booth.suspend",
  "notification.process",
  "retention.process",
]);

const OPERATIONS = new Set<Capability>([
  "business-day.open",
  "business-day.close",
  "order.create",
  "order.transition",
  "order.cancel-paid",
  "order.refund-complete",
]);

const ACTIVE_ENTITLEMENTS = new Set(["active", "grace", "cancelled-valid", "pilot"]);

function actorCapabilities(ctx: AccessContext): Set<Capability> {
  switch (ctx.actor.type) {
    case "account": return ctx.actor.role === "owner" ? OWNER : STAFF;
    case "kiosk": return ctx.actor.mode === "order" ? ORDER_KIOSK : DISPLAY_KIOSK;
    case "superadmin": return SUPERADMIN;
    case "system": return SYSTEM;
    case "guest": return new Set();
  }
}

const deny = (code: Exclude<Authorization, { allowed: true }>["code"], reason: string): Authorization =>
  ({ allowed: false, code, reason });

/**
 * 화면 표시가 아니라 서버가 사용하는 권한 정본이다.
 * 목록에 없는 capability는 기본 거부한다.
 */
export function authorize(ctx: AccessContext, capability: Capability): Authorization {
  if (ctx.actor.type === "guest") return deny("UNAUTHENTICATED", "로그인이 필요합니다.");
  if (ctx.actor.type === "account" && ctx.emailVerified !== true) return deny("EMAIL_UNVERIFIED", "이메일 인증을 먼저 완료해 주세요.");
  if (!actorCapabilities(ctx).has(capability)) return deny("FORBIDDEN", "이 작업을 수행할 권한이 없습니다.");
  if (ctx.actor.type === "account" && SHARED_REVIEW_LOCKED.has(capability) && isSharedReviewBooth(ctx.actor.boothId)) {
    return deny("FORBIDDEN", SHARED_REVIEW_REASON);
  }

  // 서비스 운영자와 system은 부스 상태/이용권 대신 각 전용 gateway가 target과 사유를 검사한다.
  if (ctx.actor.type === "superadmin" || ctx.actor.type === "system") return { allowed: true };

  const status = ctx.boothStatus;
  if (!status) return deny("BOOTH_INACTIVE", "부스 상태를 확인할 수 없습니다.");
  if (status === "deleting") return deny("BOOTH_INACTIVE", "탈퇴 처리 중인 부스입니다.");
  if (status === "suspended") {
    if (ctx.actor.type === "account" && ctx.actor.role === "owner" && !MUTATIONS.has(capability)) {
      return { allowed: true };
    }
    return deny(MUTATIONS.has(capability) ? "READ_ONLY" : "BOOTH_INACTIVE", "정지된 부스입니다.");
  }
  if (status === "closed") {
    if (ctx.actor.type === "account" && !MUTATIONS.has(capability)) return { allowed: true };
    return deny(MUTATIONS.has(capability) ? "READ_ONLY" : "BOOTH_INACTIVE", "종료된 부스입니다.");
  }

  // setup에서는 운영을 열지 않되 owner/staff가 준비 작업은 할 수 있다.
  if (status === "setup" && OPERATIONS.has(capability)) {
    return deny("BOOTH_INACTIVE", "부스 설정과 이용권 준비를 먼저 끝내 주세요.");
  }
  if (status === "setup" && ctx.actor.type === "kiosk") {
    return deny("BOOTH_INACTIVE", "아직 운영을 시작할 수 없습니다.");
  }

  const entitlement = ctx.entitlement ?? "none";
  if (!ACTIVE_ENTITLEMENTS.has(entitlement)) {
    if (OPERATIONS.has(capability) || ctx.actor.type === "kiosk") {
      return deny("ENTITLEMENT_REQUIRED", "유효한 이용권이 필요합니다.");
    }
    if (entitlement === "expired" && MUTATIONS.has(capability)) {
      return deny("READ_ONLY", "이용 기간이 끝나 읽기만 가능합니다.");
    }
  }

  return { allowed: true };
}

export function assertAuthorized(ctx: AccessContext, capability: Capability): void {
  const result = authorize(ctx, capability);
  if (!result.allowed) throw new PolicyError(result.code, result.reason);
}

/** 권한 거부. 사유 문구는 사용자용이라 DomainError 로 통과시킨다 (lib/db/context.ts 오류 모델). */
export class PolicyError extends DomainError {
  declare readonly code: Exclude<Authorization, { allowed: true }>["code"];

  constructor(code: Exclude<Authorization, { allowed: true }>["code"], message: string) {
    super(message, { code, status: code === "UNAUTHENTICATED" ? 401 : 403 });
    this.name = "PolicyError";
  }
}
