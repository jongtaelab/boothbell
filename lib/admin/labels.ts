export type AdminTone = "neutral" | "waiting" | "cooking" | "done" | "warn" | "danger";

const BOOTH_STATUS: Record<string, string> = {
  setup: "설정 중",
  active: "운영 가능",
  closed: "영업 마감",
  suspended: "운영 정지",
  deleting: "탈퇴 처리 중",
};

const SUBSCRIPTION_STATUS: Record<string, string> = {
  active: "사용 가능",
  grace: "유예 기간",
  expired: "만료",
  cancelled: "갱신 취소",
};

const CHECKOUT_STATUS: Record<string, string> = {
  created: "결제 준비",
  opened: "결제 확인 중",
  completed: "결제 완료",
  cancelled: "결제 취소",
  failed: "결제 실패",
  conflict: "결제 정보 불일치",
  expired: "결제 기한 만료",
  refunded: "환불 완료",
};

const DELIVERY_STATUS: Record<string, string> = {
  pending: "발송 대기",
  sending: "발송 중",
  sent: "발송 완료",
  failed: "최종 실패",
  skipped: "발송 생략",
  claimed: "처리 중",
};

const ACTION_LABEL: Record<string, string> = {
  "admin.login": "관리자 로그인",
  "admin.login_code_sent": "관리자 로그인 코드 발송",
  "admin.login_failed": "관리자 로그인 실패",
  "admin.login_recovery": "복구 코드로 관리자 로그인",
  "admin.logout": "관리자 로그아웃",
  "admin.password_change_failed": "관리자 비밀번호 변경 실패",
  "admin.password_changed": "관리자 비밀번호 변경",
  "admin.recovery_rotated": "관리자 복구 코드 재발급",
  "admin.recovery_rotation_failed": "관리자 복구 코드 재발급 실패",
  "admin.sessions_revoked": "관리자 세션 종료",
  "admin.contact_revealed": "주문 연락처 열람",
  "admin.booth_suspended": "부스 운영 상태 변경",
  "auth.login": "부스 계정 로그인",
  "auth.login_failed": "부스 계정 로그인 실패",
  "auth.login_unverified": "이메일 미인증 로그인 차단",
  "auth.logout": "부스 계정 로그아웃",
  "auth.password_reset": "부스 계정 비밀번호 재설정",
  "auth.reset_requested": "비밀번호 재설정 요청",
  "auth.signup": "부스 가입 완료",
  "auth.signup_code_requested": "가입 인증 코드 요청",
  "auth.signup_code_resent": "가입 인증 코드 재발송",
  "auth.signup_replaced_unverified": "미완료 가입 정보 교체",
  "booth.settings_updated": "부스 설정 변경",
  "booth.activated": "부스 운영 시작",
  "business_day.opened": "영업 시작",
  "business_day.closed": "영업 마감",
  "order.created": "주문 접수",
  "order.status_changed": "주문 상태 변경",
  "order.payment_changed": "주문 결제 방식 변경",
  "order.refund_completed": "주문 환불 완료 처리",
  "order.contact_saved": "주문 연락처 저장",
  "menu.created": "메뉴 등록",
  "menu.updated": "메뉴 수정",
  "menu.sold_out_changed": "메뉴 품절 상태 변경",
  "menu.reordered": "메뉴 순서 변경",
  "menu.archived": "메뉴 숨김",
  "kiosk.pairing_issued": "기기 연결 코드 발급",
  "kiosk.paired": "기기 연결 완료",
  "kiosk.pair_failed": "기기 연결 실패",
  "kiosk.pair_limit": "기기 연결 한도 초과",
  "kiosk.mode_changed": "기기 역할 변경",
  "kiosk.revoked": "기기 연결 해제",
  "team.invited": "팀원 초대",
  "team.invite_accepted": "팀원 초대 수락",
  "team.invite_revoked": "팀원 초대 취소",
  "team.role_changed": "팀원 권한 변경",
  "team.sessions_revoked": "팀원 세션 종료",
  "team.removed": "팀원 삭제",
  "subscription.changed": "이용권 수동 변경",
  "withdrawal.requested": "탈퇴 요청",
  "retention.booth_purged": "부스 운영 데이터 파기",
  "superadmin.read": "관리자 상세 조회",
};

const TARGET_LABEL: Record<string, string> = {
  account: "계정",
  admin_page: "관리자 화면",
  admin_session: "관리자 세션",
  booth: "부스",
  business_day: "영업일",
  kiosk: "기기",
  menu_item: "메뉴",
  order: "주문",
  school_list: "학교 목록",
  subscription: "이용권",
  superadmin: "관리자",
  team_invite: "팀원 초대",
};

const FIELD_LABEL: Record<string, string> = {
  count: "처리 건수",
  status: "상태",
  role: "권한",
  mode: "기기 역할",
  plan: "이용권",
  periodEnd: "종료 시각",
  period_end: "종료 시각",
  paymentMethod: "결제 방식",
  payment_method: "결제 방식",
  refundDone: "환불 완료",
  refund_done: "환불 완료",
  orderSteps: "주문 처리 단계",
  order_steps: "주문 처리 단계",
  notifyEnabled: "문자 알림",
  notify_enabled: "문자 알림",
  pageSize: "페이지당 주문 수",
  page_size: "페이지당 주문 수",
  listMode: "주문 목록 방식",
  list_mode: "주문 목록 방식",
  ids: "대상 목록",
};

const PLAN_LABEL: Record<string, string> = {
  "one-day": "하루 이용권",
  festival: "축제 이용권",
  "festival-large": "대형 축제 이용권",
  support: "운영 지원 이용권",
};

const EMAIL_TEMPLATE_LABEL: Record<string, string> = {
  "subscription-activated": "이용권 활성화 안내",
};

const JOB_LABEL: Record<string, string> = {
  "billing-expiry": "결제 만료 정리",
  "billing-reconcile": "결제 원장 대조",
  "email-outbox": "이메일 발송",
  integrity: "데이터 무결성 점검",
  "monitor-jobs": "운영 작업 감시",
  "notification-outbox": "문자 발송",
  "phone-purge": "연락처 파기",
  "process-mails": "이메일 발송",
  "process-notifications": "문자 발송",
  "process-retention": "보존 기한 처리",
  "process-webhooks": "결제 웹훅 처리",
  "process-withdrawals": "회원 탈퇴 처리",
  "purge-phones": "연락처 파기",
  retention: "보존 기한 처리",
};

export function boothStatusLabel(value: string): string {
  return BOOTH_STATUS[value] ?? `알 수 없음 (${value})`;
}
export function subscriptionStatusLabel(value: string): string {
  return SUBSCRIPTION_STATUS[value] ?? `알 수 없음 (${value})`;
}
export function checkoutStatusLabel(value: string): string {
  return CHECKOUT_STATUS[value] ?? `알 수 없음 (${value})`;
}
export function deliveryStatusLabel(value: string): string {
  return DELIVERY_STATUS[value] ?? `알 수 없음 (${value})`;
}
export function auditActionLabel(value: string): string {
  return ACTION_LABEL[value] ?? `기타 기록 (${value})`;
}
export function targetTypeLabel(value: string | null): string {
  return value ? (TARGET_LABEL[value] ?? `기타 대상 (${value})`) : "대상 없음";
}
export function auditFieldLabel(value: string): string {
  return FIELD_LABEL[value] ?? value;
}
export function planLabel(value: string): string {
  return PLAN_LABEL[value] ?? value;
}
export function emailTemplateLabel(value: string): string {
  return EMAIL_TEMPLATE_LABEL[value] ?? `기타 안내 (${value})`;
}
export function jobLabel(value: string): string {
  return JOB_LABEL[value] ?? value;
}

export function actorTypeLabel(value: string): string {
  return (
    ({ account: "부스 계정", kiosk: "현장 기기", superadmin: "관리자", system: "시스템" } as Record<string, string>)[
      value
    ] ?? value
  );
}

export function kioskModeLabel(value: string): string {
  return value === "order" ? "주문 태블릿" : value === "display" ? "조리·호출 화면" : value;
}

export function transactionKindLabel(value: string): string {
  return value === "payment" ? "결제" : value === "refund" ? "환불" : value;
}

export function healthTone(value: string): AdminTone {
  if (["failed", "conflict", "suspended", "deleting", "critical", "high"].includes(value)) return "danger";
  if (["pending", "opened", "created", "grace", "running"].includes(value)) return "warn";
  if (["completed", "sent", "succeeded", "active"].includes(value)) return "done";
  return "neutral";
}
