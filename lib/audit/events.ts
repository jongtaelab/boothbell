export const AUDIT_ACTIONS = [
  "booth.settings_updated",
  "booth.activated",
  "business_day.opened",
  "business_day.closed",
  "order.status_changed",
  "order.payment_changed",
  "order.refund_completed",
  "order.created",
  "order.contact_saved",
  "menu.created",
  "menu.updated",
  "menu.sold_out_changed",
  "menu.reordered",
  "menu.archived",
  "kiosk.pairing_issued",
  "kiosk.paired",
  "kiosk.mode_changed",
  "kiosk.revoked",
  "team.invited",
  "team.invite_revoked",
  "team.role_changed",
  "team.sessions_revoked",
  "team.removed",
  "subscription.changed",
  "admin.contact_revealed",
  "admin.booth_suspended",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditScalar = string | number | boolean | null;
export type AuditPayload = Readonly<Record<string, AuditScalar>>;

const SENSITIVE_KEY = /(password|passcode|token|secret|phone|email|account.?number|계좌|전화|이메일)/i;

export function assertSafeAuditPayload(payload?: AuditPayload): void {
  if (!payload) return;
  for (const key of Object.keys(payload)) {
    if (SENSITIVE_KEY.test(key)) throw new Error(`감사 로그에 민감 필드를 넣을 수 없습니다: ${key}`);
  }
}

/** 자유 입력 사유에 실수로 들어간 연락처·계좌처럼 긴 숫자·이메일을 감사 원장에서 가린다. */
export function safeAuditReason(reason?: string | null): string | null {
  const value = reason?.trim();
  if (!value) return null;
  return value.slice(0, 300)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[이메일 삭제]")
    .replace(/(?:\d[ -]?){10,16}/g, "[번호 삭제]");
}
