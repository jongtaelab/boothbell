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
  jsonb, uniqueIndex, index, time,
} from "drizzle-orm/pg-core";

/* ── enum ──────────────────────────────────────────────────── */
export const boothStatus = pgEnum("booth_status", ["setup", "active", "closed", "suspended"]);
export const accountRole = pgEnum("account_role", ["owner", "staff"]);
export const kioskMode   = pgEnum("kiosk_mode", ["order", "display"]);
export const orderStatus = pgEnum("order_status", [
  "PENDING",    // 입금 확인 대기
  "PAID",       // 입금 확인됨 · 조리 대기
  "PREPARING",  // 조리 중
  "COMPLETED",  // 수령 완료
  "CANCELLED",  // 운영자 취소 (환불은 부스가 직접)
  "EXPIRED",    // 입금 시간 초과
]);
export const notifyStatus = pgEnum("notify_status", ["none", "pending", "sent", "failed", "skipped"]);
export const subStatus    = pgEnum("subscription_status", ["active", "grace", "expired", "cancelled"]);
export const actorType    = pgEnum("actor_type", ["account", "kiosk", "superadmin", "system"]);

/* ── Booth : 구독 주체 · 판매 채널 · 격리 경계 ───────────────── */
export const booth = pgTable("booth", {
  id:   uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  status: boothStatus("status").notNull().default("setup"),
  isDemo:        boolean("is_demo").notNull().default(false),
  demoExpiresAt: timestamp("demo_expires_at", { withTimezone: true }),

  // 입금 정보 — 손님 돈이 갈 곳. 부스벨은 거치지 않는다.
  accountHolder:     text("account_holder"),
  bankName:          text("bank_name"),
  accountNumberEnc:  text("account_number_enc"),   // 암호화 저장
  qrImageUrl:        text("qr_image_url"),
  paymentMemo:       text("payment_memo"),

  // 운영 설정
  orderExpireSec:   integer("order_expire_sec").notNull().default(300),
  simpleMode:       boolean("simple_mode").notNull().default(false),
  businessDayStart: time("business_day_start").notNull().default("05:00:00"),
  notifyEnabled:    boolean("notify_enabled").notNull().default(true),
  notifyDailyLimit: integer("notify_daily_limit").notNull().default(100),

  // 결제 연결 — 그로블 ?ref= 토큰
  sellerReference: text("seller_reference"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("booth_slug_uq").on(t.slug),
  uniqueIndex("booth_seller_ref_uq").on(t.sellerReference),
  index("booth_status_idx").on(t.status),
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
  createdAt:    timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("account_email_uq").on(t.email),
  index("account_booth_idx").on(t.boothId),
]);

/* ── Subscription ───────────────────────────────────────────── */
export const subscription = pgTable("subscription", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  plan:        text("plan").notNull(),              // day | festival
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

/* ── Kiosk : 손님 기기. 계정이 아니라 기기 토큰이다 ──────────── */
export const kiosk = pgTable("kiosk", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").notNull().references(() => booth.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mode: kioskMode("mode").notNull(),          // 발급 시 고정. 나중에 못 바꾼다.
  tokenHash:       text("token_hash"),
  pairingCode:     text("pairing_code"),      // 6자리 · 5분 · 1회용
  pairingExpires:  timestamp("pairing_expires", { withTimezone: true }),
  lastSeen:        timestamp("last_seen", { withTimezone: true }),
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

  serviceDate: date("service_date").notNull(),      // business_day_start 기준 영업일
  queueNumber: integer("queue_number").notNull(),
  totalAmount: integer("total_amount").notNull(),
  status:      orderStatus("status").notNull().default("PENDING"),
  memo:        text("memo"),
  idempotencyKey: text("idempotency_key").notNull(),
  payerMemo:      text("payer_memo"),
  cancelReason:   text("cancel_reason"),
  calledAt:       timestamp("called_at", { withTimezone: true }),

  // 문자 알림 — 전화번호는 발송 직후 지운다. 로그에도 남기지 않는다.
  phoneEnc:      text("phone_enc"),
  notifyConsent: boolean("notify_consent").notNull().default(false),
  notifyStatus:  notifyStatus("notify_status").notNull().default("none"),
  notifiedAt:    timestamp("notified_at", { withTimezone: true }),
  notifyError:   text("notify_error"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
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

/* ── AuditLog : append-only. 수정·삭제 경로를 만들지 않는다 ──── */
export const auditLog = pgTable("audit_log", {
  id:      uuid("id").primaryKey().defaultRandom(),
  boothId: uuid("booth_id").references(() => booth.id, { onDelete: "set null" }),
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
}, (t) => [
  uniqueIndex("webhook_event_uq").on(t.provider, t.eventId),
  index("webhook_unprocessed_idx").on(t.processedAt),
]);

export const schema = {
  booth, account, subscription, kiosk, menuItem, order, orderItem,
  queueCounter, notifyCounter, auditLog, webhookEvent,
};
