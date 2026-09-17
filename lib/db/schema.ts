/**
 * 부스벨 DB 스키마
 * 출처: docs/05-data-model.md
 *
 * 규칙
 *  - 모든 테넌트 테이블의 첫 컬럼은 booth_id. 격리의 유일한 기준이다.
 *  - 금액은 원 단위 정수. 소수점을 쓰지 않는다.
 *  - 전화번호·계좌번호는 평문 저장 금지 (phone_enc / account_number_enc).
 */
import {
  pgTable, pgEnum, uuid, text, integer, boolean, timestamp, date,
  jsonb, uniqueIndex, index, smallint,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/* ── enum ──────────────────────────────────────────────────── */
export const boothStatus = pgEnum("booth_status", ["setup", "active", "closed", "suspended", "deleting"]);
export const accountRole = pgEnum("account_role", ["owner", "staff"]);
export const kioskMode   = pgEnum("kiosk_mode", ["order", "display"]);
export const orderStatus = pgEnum("order_status", [
  "PENDING",    // 결제 대기 (계좌이체: 입금 확인 대기 / 현금: 현금 수령 대기)
  "PAID",       // 결제 확인됨 · 조리 대기
  "PREPARING",  // 조리 중
  "COMPLETED",  // 수령 완료
  "CANCELLED",  // 운영자 취소 · 마감 일괄 취소 (환불은 부스가 직접)
]);
export const paymentMethod = pgEnum("payment_method", ["transfer", "cash"]);
export const listMode      = pgEnum("list_mode", ["scroll", "pages"]);
export const notifyStatus = pgEnum("notify_status", ["none", "pending", "sent", "failed", "skipped"]);
export const subStatus    = pgEnum("subscription_status", ["active", "grace", "expired", "cancelled"]);
export const actorType    = pgEnum("actor_type", ["account", "kiosk", "superadmin", "system"]);
export const withdrawalScope = pgEnum("withdrawal_scope", ["account", "booth"]);
export const withdrawalMode = pgEnum("withdrawal_mode", ["grace", "immediate"]);
export const withdrawalStatus = pgEnum("withdrawal_status", ["pending", "cancelled", "processing", "completed", "failed"]);
/** 부스 소속 — 학교 축제 / 그 밖의 행사 (0018 · D-093) */
export const boothEventKind = pgEnum("booth_event_kind", ["school", "other"]);

/* ── Booth : 구독 주체 · 판매 채널 · 격리 경계 ───────────────── */
export const booth = pgTable("booth", {
  id:   uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  status: boothStatus("status").notNull().default("setup"),
  suspendedFrom: boothStatus("suspended_from"),
  isDemo:        boolean("is_demo").notNull().default(false),
  demoExpiresAt: timestamp("demo_expires_at", { withTimezone: true }),

  // 입금 정보 — 손님 돈이 갈 곳. 부스벨은 거치지 않는다.
  accountHolder:     text("account_holder"),
  bankName:          text("bank_name"),
  accountNumberEnc:  text("account_number_enc"),   // 암호화 저장
  qrImageUrl:        text("qr_image_url"),
  paymentMemo:       text("payment_memo"),

  // 운영 설정 — 영업일은 시각이 아니라 「영업 시작」·「마감」 버튼으로 연다 (business_day)
  // 주문 처리 단계 (D-075). PENDING 이 어디로 나가는지를 정한다.
  //   3 = PAID → PREPARING → COMPLETED · 2 = PREPARING → COMPLETED · 1 = COMPLETED 직행
  orderSteps:       smallint("order_steps").notNull().default(3),
  // 주문 목록 보기 (D-078)
  listMode:         listMode("list_mode").notNull().default("scroll"),
  pageSize:         integer("page_size").notNull().default(20),
  notifyEnabled:    boolean("notify_enabled").notNull().default(true),
  notifyDailyLimit: integer("notify_daily_limit").notNull().default(100),

  // 결제 연결 — 그로블 ?ref= 토큰
  sellerReference: text("seller_reference"),

  // 소속 — 가입할 때 한 번 정하고 바꾸지 않는다 (drizzle/0018 트리거 · lib/schools/affiliation.ts)
  //   school_code NULL + school_name 있음 = 목록에 없어 직접 입력한 학교 (/admin/schools)
  //   school_name 은 목록에서 골라도 그때 이름을 복사해 둔다 (교명 변경·폐교 뒤에도 표시)
  eventKind:  boothEventKind("event_kind"),
  schoolCode: text("school_code"),
  schoolName: text("school_name"),
  schoolKind: text("school_kind").$type<"univ" | "college">(),
  department: text("department"),
  eventName:  text("event_name"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("booth_slug_uq").on(t.slug),
  uniqueIndex("booth_seller_ref_uq").on(t.sellerReference),
  index("booth_status_idx").on(t.status),
  index("booth_school_code_idx").on(t.schoolCode).where(sql`school_code IS NOT NULL`),
  index("booth_school_unlisted_idx").on(t.createdAt).where(sql`event_kind = 'school' AND school_code IS NULL`),
]);

/* ── Account : 팀 계정 ──────────────────────────────────────── */
export const account = pgTable("account", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  email:        text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  role:         accountRole("role").notNull().default("staff"),
  name:         text("name").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  lastLoginAt:  timestamp("last_login_at", { withTimezone: true }),
  deletionRequestedAt: timestamp("deletion_requested_at", { withTimezone: true }),
  deletionScheduledAt: timestamp("deletion_scheduled_at", { withTimezone: true }),
  createdAt:    timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("account_email_uq").on(t.email),
  index("account_booth_idx").on(t.boothId),
]);

/* ── Session : 로그인 세션. 쿠키엔 원문, DB엔 해시만 ──────────────
 * 즉시 무효화(04 §5.1)가 필요해서 서명 쿠키가 아니라 테이블이다.
 * ★ 부스는 account.booth_id 가 아니라 여기 booth_id 에서 읽는다 —
 *   1계정=여러부스로 넘어갈 길을 남긴다 (in-progress/2026-09-10_한계정_여러부스_검토)
 * ★ UPDATE 는 revoked_at · last_seen_at 컬럼만 허용된다 (drizzle/0002_app_role.sql).
 *   누가 로그인한 세션인지(account_id)는 아무도 바꿀 수 없다. */
export const session = pgTable("session", {
  id:        uuid("id").primaryKey().defaultRandom(),
  boothId:   uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull().references(() => account.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt:  timestamp("expires_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt:  timestamp("revoked_at", { withTimezone: true }),
  ip:        text("ip"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("session_token_uq").on(t.tokenHash),
  index("session_account_idx").on(t.accountId),
]);

/* ── PasswordReset : 재설정 링크. 1회용 · 30분 (04 §5.1) ─────────
 * system 만 읽고 쓴다. account·kiosk·superadmin 은 0행. */
export const passwordReset = pgTable("password_reset", {
  id:        uuid("id").primaryKey().defaultRandom(),
  boothId:   uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull().references(() => account.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt:    timestamp("used_at", { withTimezone: true }),
  requestedIp: text("requested_ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("pwreset_token_uq").on(t.tokenHash),
  index("pwreset_account_idx").on(t.accountId),
]);

/* ── EmailVerification : 30분 1회용 인증 링크 ─────────────── */
export const emailVerification = pgTable("email_verification", {
  id: uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull().references(() => account.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  requestedIp: text("requested_ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("email_verify_token_uq").on(t.tokenHash),
  index("email_verify_account_idx").on(t.accountId, t.createdAt),
]);

/* Internal operators never share the booth account/session tables. */
export const superAdmin = pgTable("super_admin", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  /** 인증 앱 비밀키. 2026-09-16 이메일 코드 전환(0015)으로 더 쓰지 않는다 — 되돌릴 여지로 컬럼만 남겼다 */
  totpSecretEnc: text("totp_secret_enc"),
  lastTotpStep: integer("last_totp_step").notNull().default(-1),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("super_admin_email_uq").on(t.email)]);

export const adminSession = pgTable("admin_session", {
  id: uuid("id").primaryKey().defaultRandom(),
  adminId: uuid("admin_id").notNull().references(() => superAdmin.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  recovered: boolean("recovered").notNull().default(false),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("admin_session_token_uq").on(t.tokenHash), index("admin_session_admin_idx").on(t.adminId)]);

export const adminRecoveryCode = pgTable("admin_recovery_code", {
  id: uuid("id").primaryKey().defaultRandom(),
  adminId: uuid("admin_id").notNull().references(() => superAdmin.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("admin_recovery_hash_uq").on(t.codeHash), index("admin_recovery_admin_idx").on(t.adminId)]);

/* ── AdminEmailChallenge : 1단계(이메일+비밀번호) 통과 뒤 이메일 코드 대기 (0015) ─────
   challenge·code 는 HMAC 해시만 넣는다. 원문은 쿠키와 메일에만 있다. */
export const adminEmailChallenge = pgTable("admin_email_challenge", {
  id: uuid("id").primaryKey().defaultRandom(),
  adminId: uuid("admin_id").notNull().references(() => superAdmin.id, { onDelete: "cascade" }),
  purpose: text("purpose").notNull(),
  challengeHash: text("challenge_hash").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  sentCount: integer("sent_count").notNull().default(1),
  lastSentAt: timestamp("last_sent_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("admin_email_challenge_hash_uq").on(t.challengeHash), index("admin_email_challenge_admin_idx").on(t.adminId, t.createdAt.desc())]);

/* ── SignupChallenge : 가입 폼 제출 뒤 이메일 코드 대기 (0017 · D-092) ─────
   부스·계정이 아직 없어 booth_id 가 없다. system 만 읽고 쓴다.
   challenge·code 는 HMAC 해시, 비밀번호는 scrypt 해시만 넣는다. 코드를 맞히면 이 행으로 부스·계정을 만든다. */
export const signupChallenge = pgTable("signup_challenge", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  boothName: text("booth_name").notNull(),
  challengeHash: text("challenge_hash").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  sentCount: integer("sent_count").notNull().default(1),
  lastSentAt: timestamp("last_sent_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // 소속 — 코드 확인 때 booth 로 그대로 옮긴다 (0018 · D-093). NULL 은 0018 이전에 만든 대기 행
  eventKind:  boothEventKind("event_kind"),
  schoolCode: text("school_code"),
  schoolName: text("school_name"),
  schoolKind: text("school_kind").$type<"univ" | "college">(),
  department: text("department"),
  eventName:  text("event_name"),
}, (t) => [uniqueIndex("signup_challenge_hash_uq").on(t.challengeHash), index("signup_challenge_email_idx").on(t.email, t.createdAt.desc())]);

/* ── TeamInvite : owner가 만드는 24시간 1회용 staff 초대 ───── */
export const teamInvite = pgTable("team_invite", {
  id: uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => account.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("team_invite_token_uq").on(t.tokenHash),
  index("team_invite_booth_idx").on(t.boothId, t.expiresAt),
]);

/* ── Subscription ───────────────────────────────────────────── */
export const subscription = pgTable("subscription", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  plan:        text("plan").notNull(),              // one-day | festival | festival-large | support
  status:      subStatus("status").notNull().default("active"),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  periodEnd:   timestamp("period_end", { withTimezone: true }).notNull(),
  graceUntil:  timestamp("grace_until", { withTimezone: true }),
  provider:    text("provider").notNull().default("groble"),
  providerRef: text("provider_ref"),
  licenseCode: text("license_code"),
  lastEventAt: timestamp("last_event_at", { withTimezone: true }),
  createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("subscription_booth_idx").on(t.boothId, t.status)]);

/* 삭제 대상과 FK를 맺지 않는다. 삭제 완료 뒤에도 상태만 남기는 운영 원장이다. */
export const withdrawalRequest = pgTable("withdrawal_request", {
  id: uuid("id").primaryKey().defaultRandom(),
  scope: withdrawalScope("scope").notNull(),
  mode: withdrawalMode("mode").notNull(),
  status: withdrawalStatus("status").notNull().default("pending"),
  accountId: uuid("account_id").notNull(),
  boothId: uuid("booth_id").notNull(),
  previousBoothStatus: text("previous_booth_status"),
  purgeAt: timestamp("purge_at", { withTimezone: true }).notNull(),
  recoveryTokenHash: text("recovery_token_hash"),
  // 실제 DB 는 0004 의 컬럼 UNIQUE 제약(Postgres 기본 이름)이다. 드리프트 테스트가 이 이름을 대조한다 (2026-09-14)
  idempotencyKey: text("idempotency_key").notNull().unique("withdrawal_request_idempotency_key_key"),
  attempts: integer("attempts").notNull().default(0),
  lastErrorCode: text("last_error_code"),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("withdrawal_recovery_token_uq").on(t.recoveryTokenHash),
  index("withdrawal_due_idx").on(t.status, t.purgeAt),
  // 진행 중인 탈퇴는 계정·부스당 하나 — 0004 의 부분 고유 인덱스와 같은 조건 (2026-09-15 선언 · S2-5)
  uniqueIndex("withdrawal_active_account_uq").on(t.accountId)
    .where(sql`status IN ('pending', 'processing', 'failed')`),
  uniqueIndex("withdrawal_active_booth_uq").on(t.boothId)
    .where(sql`scope = 'booth' AND status IN ('pending', 'processing', 'failed')`),
]);

export const legalBillingRecord = pgTable("legal_billing_record", {
  id: uuid("id").primaryKey().defaultRandom(),
  withdrawalRequestId: uuid("withdrawal_request_id").notNull(),
  provider: text("provider").notNull(),
  providerRef: text("provider_ref").notNull(),
  plan: text("plan").notNull(),
  status: text("status").notNull(),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
  retentionUntil: timestamp("retention_until", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /* 0016 — 거래 단위 보존. 결제 원장이 없던 과거 행은 NULL 이다. */
  kind:        text("kind"),                  // payment · refund
  amount:      integer("amount"),
  currency:    text("currency"),
  merchantUid: text("merchant_uid"),
  occurredAt:  timestamp("occurred_at", { withTimezone: true }),
}, (t) => [
  index("legal_billing_retention_idx").on(t.retentionUntil),
  index("legal_billing_txn_idx").on(t.withdrawalRequestId, t.provider, t.providerRef),
]);

/* ── Kiosk : 손님 기기. 계정이 아니라 기기 토큰이다 ──────────── */
export const kiosk = pgTable("kiosk", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mode: kioskMode("mode").notNull(),          // owner 가 변경 가능. 세션은 매 요청 현재 값을 다시 읽는다.
  tokenHash:       text("token_hash"),
  pairingCode:     text("pairing_code"),      // 6자리 · 5분 · 1회용
  pairingExpires:  timestamp("pairing_expires", { withTimezone: true }),
  pairingAttempts: integer("pairing_attempts").notNull().default(0),
  lastSeen:        timestamp("last_seen", { withTimezone: true }),
  pairedAt:        timestamp("paired_at", { withTimezone: true }),
  revokedAt:       timestamp("revoked_at", { withTimezone: true }),
  createdAt:       timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("kiosk_booth_idx").on(t.boothId),
  uniqueIndex("kiosk_pairing_uq").on(t.pairingCode),
]);

/* ── MenuItem ───────────────────────────────────────────────── */
export const menuItem = pgTable("menu_item", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  name:        text("name").notNull(),
  price:       integer("price").notNull(),     // 원 단위 정수
  description: text("description"),
  imageUrl:    text("image_url"),
  isSoldOut:   boolean("is_sold_out").notNull().default(false),
  sortOrder:   integer("sort_order").notNull().default(0),
  isActive:    boolean("is_active").notNull().default(true),  // 소프트 삭제
  createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("menu_booth_idx").on(t.boothId, t.isActive, t.sortOrder)]);

/* ── Order ──────────────────────────────────────────────────── */
export const order = pgTable("order", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  kioskId: uuid("kiosk_id").references(() => kiosk.id, { onDelete: "set null" }),

  serviceDate: date("service_date").notNull(),      // 열린 business_day 의 값을 복사한다 (시각 계산 아님)
  queueNumber: integer("queue_number").notNull(),
  totalAmount: integer("total_amount").notNull(),
  status:      orderStatus("status").notNull().default("PENDING"),
  idempotencyKey: text("idempotency_key").notNull(),
  payerMemo:      text("payer_memo"),

  // 결제 — 손님이 K2 에서 고른다. PENDING · PAID · PREPARING 에서 바꿀 수 있고 시재가 함께 움직인다 (D-076).
  paymentMethod: paymentMethod("payment_method").notNull().default("transfer"),
  cashReceived:  integer("cash_received"),   // 현금으로 받은 금액
  changeAmount:  integer("change_amount"),   // 거스름돈 = cash_received − total_amount
  refundAmount:  integer("refund_amount"),   // 결제 후 취소 시 환불해야 할 금액 (= total_amount). 현금·이체 공통
  refundDone:    boolean("refund_done").notNull().default(false),  // 운영자가 [환불 완료] 체크

  cancelReason:   text("cancel_reason"),
  cancelledAt:    timestamp("cancelled_at", { withTimezone: true }),
  calledAt:       timestamp("called_at", { withTimezone: true }),

  // 문자 알림 · 손님 연락 — 마감 후 7일 보관 · business_day.phone_purge_at 에 지운다. 로그에는 남기지 않는다.
  phoneEnc:      text("phone_enc"),
  notifyConsent: boolean("notify_consent").notNull().default(false),
  notifyStatus:  notifyStatus("notify_status").notNull().default("none"),
  notifiedAt:    timestamp("notified_at", { withTimezone: true }),
  notifyError:   text("notify_error"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt:    timestamp("paid_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [
  // 같은 주문이 두 번 만들어지지 않게 — 키오스크 재시도 방어
  uniqueIndex("order_idem_uq").on(t.boothId, t.idempotencyKey),
  uniqueIndex("order_queue_uq").on(t.boothId, t.serviceDate, t.queueNumber),
  index("order_queue_idx").on(t.boothId, t.status, t.createdAt),
  index("order_called_idx").on(t.boothId, t.calledAt),
]);

/* ── OrderItem : 스냅샷 저장이 핵심 ─────────────────────────── */
export const orderItem = pgTable("order_item", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").notNull().references(() => order.id, { onDelete: "cascade" }),
  menuItemId: uuid("menu_item_id").references(() => menuItem.id, { onDelete: "set null" }),
  // 메뉴 가격이 축제 중 바뀌어도 과거 주문 금액은 변하지 않는다
  nameSnapshot:  text("name_snapshot").notNull(),
  priceSnapshot: integer("price_snapshot").notNull(),
  quantity:      integer("quantity").notNull(),
  subtotal:      integer("subtotal").notNull(),
}, (t) => [index("order_item_order_idx").on(t.boothId, t.orderId)]);

/* ── BusinessDay : 영업 시작 · 마감 · 시재 (docs/05 §4.11) ───── */
export const businessDay = pgTable("business_day", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  serviceDate: date("service_date").notNull(),        // 「영업 시작」을 누른 날짜 (Asia/Seoul). 자정을 넘겨도 마감 전까지 같은 영업일
  openedAt:    timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
  openedBy:    uuid("opened_by").references(() => account.id, { onDelete: "set null" }),
  openingCash: integer("opening_cash").notNull().default(0),   // 시작 현금
  closedAt:    timestamp("closed_at", { withTimezone: true }), // NULL = 영업 중
  closedBy:    uuid("closed_by").references(() => account.id, { onDelete: "set null" }),
  countedCash:  integer("counted_cash"),    // 마감 때 센 실제 현금
  expectedCash: integer("expected_cash"),   // 마감 때 계산해 저장 (docs/06 §6 시재 계산)
  cashNote:     text("cash_note"),          // 차액 메모
  phonePurgeAt: timestamp("phone_purge_at", { withTimezone: true }),  // = closed_at + 7일. 이 영업일 주문의 전화번호를 지우는 시각
}, (t) => [
  uniqueIndex("business_day_date_uq").on(t.boothId, t.serviceDate),
  // 부스당 열린 영업일은 최대 1개
  uniqueIndex("business_day_open_uq").on(t.boothId).where(sql`closed_at is null`),
  index("business_day_purge_idx").on(t.phonePurgeAt).where(sql`phone_purge_at is not null`),
]);

/* ── QueueCounter : 대기번호 원자적 발급 (docs/05 §5.2) ──────── */
export const queueCounter = pgTable("queue_counter", {
  boothId:     uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  serviceDate: date("service_date").notNull(),
  lastNumber:  integer("last_number").notNull().default(0),
}, (t) => [uniqueIndex("queue_counter_pk").on(t.boothId, t.serviceDate)]);

/* ── NotifyCounter : 하루 문자 한도 ─────────────────────────── */
export const notifyCounter = pgTable("notify_counter", {
  boothId:     uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  serviceDate: date("service_date").notNull(),
  sentCount:   integer("sent_count").notNull().default(0),
}, (t) => [uniqueIndex("notify_counter_pk").on(t.boothId, t.serviceDate)]);

/* ── NotificationOutbox : 주문 커밋과 문자 발송을 분리 ─────── */
export const notificationOutbox = pgTable("notification_outbox", {
  id: uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").notNull().references(() => order.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  providerMessageId: text("provider_message_id"),
  lastErrorCode: text("last_error_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("notification_order_uq").on(t.orderId),
  index("notification_pending_idx").on(t.status, t.nextAttemptAt),
]);

/* ── AuditLog : append-only. 수정·삭제 경로를 만들지 않는다 ──── */
export const auditLog = pgTable("audit_log", {
  id:      uuid("id").primaryKey().defaultRandom(),
  // ★ FK 를 걸지 않는다 (2026.09.10). 예전엔 ON DELETE SET NULL 이었는데
  //   SET NULL 은 UPDATE 라서 수정 금지 트리거에 막혀 **부스를 지울 수 없었다.**
  //   그리고 SET NULL 은 "누구의 기록이었나" 를 지운다 — 감사 로그가 할 일이 아니다.
  //   부스가 사라져도 id 는 남긴다. → drizzle/0003_auth.sql
  boothId: uuid("booth_id"),
  actorType: actorType("actor_type").notNull(),
  actorId:   uuid("actor_id"),
  action:     text("action").notNull(),
  targetType: text("target_type"),
  targetId:   uuid("target_id"),
  before: jsonb("before"),
  after:  jsonb("after"),
  reason: text("reason"),
  ip:        text("ip"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("audit_booth_idx").on(t.boothId, t.createdAt),
  index("audit_actor_idx").on(t.actorType, t.createdAt),
  // IP 기준 로그인 제한이 이 인덱스로 센다 (lib/auth/throttle.ts)
  index("audit_auth_ip_idx").on(t.action, t.ip, t.createdAt),
]);

/* ── WebhookEvent : 원본을 먼저 저장한다 (docs/05 §4.4) ──────── */
export const webhookEvent = pgTable("webhook_event", {
  id:        uuid("id").primaryKey().defaultRandom(),
  provider:  text("provider").notNull().default("groble"),
  eventId:   text("event_id").notNull(),
  eventType: text("event_type").notNull(),
  payload:   jsonb("payload").notNull(),
  signatureOk: boolean("signature_ok").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  error:       text("error"),
  receivedAt:  timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  /* 0016 — 공식 봉투 필드와 처리 상태. 기존 행과 호환되도록 전부 nullable. */
  eventVersion:   text("event_version"),
  occurredAt:     timestamp("occurred_at", { withTimezone: true }),
  idempotencyKey: text("idempotency_key"),
  bodySha256:     text("body_sha256"),
  bodyBytes:      integer("body_bytes"),
  attempts:       integer("attempts").notNull().default(0),
  nextAttemptAt:  timestamp("next_attempt_at", { withTimezone: true }),
  errorCode:      text("error_code"),
}, (t) => [
  uniqueIndex("webhook_event_uq").on(t.provider, t.eventId),
  index("webhook_unprocessed_idx").on(t.processedAt),
  uniqueIndex("webhook_event_idempotency_uq").on(t.provider, t.idempotencyKey).where(sql`idempotency_key IS NOT NULL`),
  index("webhook_event_retry_idx").on(t.processedAt, t.nextAttemptAt).where(sql`processed_at IS NULL`),
]);

/* ── 결제 원장 (0016 · 그로블 결제 실연동) ─────────────────────
 * billing_checkout    : 결제 버튼을 누른 한 번의 의도. 참조값은 해시로만 둔다
 * billing_transaction : 결제·환불의 최소 원장. 고치지 않고 덧붙인다 (UPDATE·DELETE 권한 없음)
 * email_outbox        : 거래성 메일 대기열 (문자 outbox 와 별개)
 * 구매자 개인정보는 어디에도 넣지 않는다. */
export const billingCheckout = pgTable("billing_checkout", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull(),
  planKey: text("plan_key").notNull(),
  expectedAmount: integer("expected_amount").notNull(),
  expectedContentId: text("expected_content_id"),
  expectedOptionId: text("expected_option_id"),
  maxCouponDiscount: integer("max_coupon_discount").notNull().default(0),
  currency: text("currency").notNull().default("KRW"),
  festivalStart: date("festival_start").notNull(),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  periodEnd:   timestamp("period_end", { withTimezone: true }).notNull(),
  referenceHash: text("reference_hash").notNull(),
  status:  text("status").notNull().default("created"), // created·opened·completed·cancelled·failed·conflict·expired·refunded
  refundRequestedAt: timestamp("refund_requested_at", { withTimezone: true }),
  merchantUid: text("merchant_uid"),
  lastEventAt: timestamp("last_event_at", { withTimezone: true }),
  expiresAt:   timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("billing_checkout_reference_uq").on(t.referenceHash),
  uniqueIndex("billing_checkout_merchant_uq").on(t.merchantUid).where(sql`merchant_uid IS NOT NULL`),
  uniqueIndex("billing_checkout_open_uq").on(t.boothId).where(sql`status IN ('created', 'opened')`),
  index("billing_checkout_booth_idx").on(t.boothId, t.createdAt),
  index("billing_checkout_expiry_idx").on(t.status, t.expiresAt),
]);

export const billingTransaction = pgTable("billing_transaction", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  checkoutId: uuid("checkout_id").references(() => billingCheckout.id, { onDelete: "set null" }),
  subscriptionId: uuid("subscription_id").references(() => subscription.id, { onDelete: "set null" }),
  provider: text("provider").notNull().default("groble"),
  providerEventId: text("provider_event_id").notNull(),
  merchantUid: text("merchant_uid").notNull(),
  kind:   text("kind").notNull(),   // payment · refund
  amount: integer("amount").notNull(),
  originalAmount: integer("original_amount"),
  couponDiscountAmount: integer("coupon_discount_amount"),
  optionDiscountAmount: integer("option_discount_amount"),
  currency: text("currency").notNull().default("KRW"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("billing_transaction_event_uq").on(t.provider, t.providerEventId),
  index("billing_transaction_booth_idx").on(t.boothId, t.occurredAt),
  index("billing_transaction_merchant_idx").on(t.merchantUid),
]);

export const emailOutbox = pgTable("email_outbox", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").references(() => booth.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull(),
  template: text("template").notNull(),
  dedupeKey: text("dedupe_key").notNull(),
  payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
  status:  text("status").notNull().default("pending"), // pending·sending·sent·failed·skipped
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  providerMessageId: text("provider_message_id"),
  lastErrorCode: text("last_error_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("email_outbox_dedupe_uq").on(t.template, t.dedupeKey),
  index("email_outbox_pending_idx").on(t.status, t.nextAttemptAt),
]);

/* ── SchemaMigration : db:setup 의 적용 이력 (drizzle/0000_migration_journal.sql) ──
 * 앱 코드는 읽지도 쓰지도 않는다 (0002 에서 앱 역할 권한 회수). 드리프트 테스트 대상으로만 정의한다. */
export const schemaMigration = pgTable("schema_migration", {
  name:      text("name").primaryKey(),
  checksum:  text("checksum").notNull(),
  kind:      text("kind").notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ── 운영 원장 (drizzle/0014 · 2026-09-15) ─────────────────────────
 * cron 실행 · 경보 · 부스 보존 상태. 개인정보·원문 오류를 넣지 않는다. system 이 쓰고 살아 있는 관리자만 읽는다. */
export const opsJobRun = pgTable("ops_job_run", {
  id:         uuid("id").primaryKey().defaultRandom(),
  job:        text("job").notNull(),
  status:     text("status").notNull().default("running"),   // running · succeeded · failed
  startedAt:  timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  processed:  integer("processed").notNull().default(0),
  errorCode:  text("error_code"),
  details:    jsonb("details"),
}, (t) => [index("ops_job_run_job_idx").on(t.job, t.startedAt)]);

export const opsAlert = pgTable("ops_alert", {
  id:            uuid("id").primaryKey().defaultRandom(),
  severity:      text("severity").notNull(),                   // critical · high · normal
  code:          text("code").notNull(),
  job:           text("job").notNull(),
  count:         integer("count").notNull().default(0),
  runId:         uuid("run_id"),
  dedupeKey:     text("dedupe_key").notNull(),
  suppressed:    boolean("suppressed").notNull().default(false),
  deliveredAt:   timestamp("delivered_at", { withTimezone: true }),
  deliveryError: text("delivery_error"),
  createdAt:     timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ops_alert_dedupe_idx").on(t.dedupeKey, t.createdAt)]);

/** 구독 만료 +60일 통지 → +90일 운영 데이터 파기 (11-legal-privacy §4.1 · §4.3) */
export const boothRetention = pgTable("booth_retention", {
  boothId:      uuid("booth_id").primaryKey().references(() => booth.id, { onDelete: "cascade" }),
  expiredAt:    timestamp("expired_at", { withTimezone: true }).notNull(),
  noticeDueAt:  timestamp("notice_due_at", { withTimezone: true }).notNull(),
  noticeSentAt: timestamp("notice_sent_at", { withTimezone: true }),
  purgeDueAt:   timestamp("purge_due_at", { withTimezone: true }).notNull(),
  purgedAt:     timestamp("purged_at", { withTimezone: true }),
  status:       text("status").notNull().default("waiting_notice"), // waiting_notice · notice_sent · blocked_storage · purged
  updatedAt:    timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const schema = {
  booth, account, session, passwordReset, emailVerification, teamInvite, subscription, withdrawalRequest, legalBillingRecord, kiosk, menuItem, order, orderItem,
  businessDay, queueCounter, notifyCounter, notificationOutbox, auditLog, webhookEvent,
  billingCheckout, billingTransaction, emailOutbox,
  superAdmin, adminSession, adminRecoveryCode, adminEmailChallenge, signupChallenge, schemaMigration, opsJobRun, opsAlert, boothRetention,
};
