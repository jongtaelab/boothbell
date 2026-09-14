-- ═══════════════════════════════════════════════════════════════
-- 기본 테이블 — 빈 DB 에서 부스벨을 처음부터 만들 때 가장 먼저 적용한다
--
-- ★ 왜 이 파일이 생겼나 (2026-09-14)
--   처음 12개 테이블과 enum 9개는 drizzle-kit push 로 만들어졌고, push 는 RLS 정책을
--   지우는 문제로 막혔다. 그래서 저장소만으로는 새 DB 를 만들 수 없었다.
--   이 파일은 그 빈자리를 채운다. → claude/in-progress/2026-09-14_DB_기초_재현/
--
-- ★ 만든 방법
--   `npm run db:generate:review` (drizzle-kit generate, 저장소 밖 출력) 결과에서
--   기본 테이블 12개 · enum 9개 · 그 사이 외래 키 · 인덱스만 골라 멱등하게 바꿨다.
--   탈퇴 enum 3개는 0004 가, 나머지 10개 테이블은 0003~0010 이 만든다.
--   이후 파일이 ADD COLUMN IF NOT EXISTS 로 붙인 컬럼도 현재 schema.ts 대로 여기 들어 있다.
--
-- ★ 이미 적용된 파일이다. 고치지 않는다. 스키마가 바뀌면 새 번호 파일로 쓴다.
--   기존 DB 는 이 파일을 실행하지 않고 `npm run db:setup -- --baseline` 으로 기록만 남긴다.
-- ═══════════════════════════════════════════════════════════════

-- ── enum ──────────────────────────────────────────────────────
DO $$ BEGIN CREATE TYPE "public"."booth_status" AS ENUM('setup', 'active', 'closed', 'suspended', 'deleting'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "public"."account_role" AS ENUM('owner', 'staff'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "public"."kiosk_mode" AS ENUM('order', 'display'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "public"."order_status" AS ENUM('PENDING', 'PAID', 'PREPARING', 'COMPLETED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "public"."payment_method" AS ENUM('transfer', 'cash'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "public"."list_mode" AS ENUM('scroll', 'pages'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "public"."notify_status" AS ENUM('none', 'pending', 'sent', 'failed', 'skipped'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "public"."subscription_status" AS ENUM('active', 'grace', 'expired', 'cancelled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "public"."actor_type" AS ENUM('account', 'kiosk', 'superadmin', 'system'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 테이블 ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "booth" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"status" "booth_status" DEFAULT 'setup' NOT NULL,
	"suspended_from" "booth_status",
	"is_demo" boolean DEFAULT false NOT NULL,
	"demo_expires_at" timestamp with time zone,
	"account_holder" text,
	"bank_name" text,
	"account_number_enc" text,
	"qr_image_url" text,
	"payment_memo" text,
	"order_steps" smallint DEFAULT 3 NOT NULL,
	"list_mode" "list_mode" DEFAULT 'scroll' NOT NULL,
	"page_size" integer DEFAULT 20 NOT NULL,
	"notify_enabled" boolean DEFAULT true NOT NULL,
	"notify_daily_limit" integer DEFAULT 100 NOT NULL,
	"seller_reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booth_id" uuid NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "account_role" DEFAULT 'staff' NOT NULL,
	"name" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"last_login_at" timestamp with time zone,
	"deletion_requested_at" timestamp with time zone,
	"deletion_scheduled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "subscription" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booth_id" uuid NOT NULL,
	"plan" text NOT NULL,
	"status" "subscription_status" DEFAULT 'active' NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"grace_until" timestamp with time zone,
	"provider" text DEFAULT 'groble' NOT NULL,
	"provider_ref" text,
	"license_code" text,
	"last_event_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "kiosk" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booth_id" uuid NOT NULL,
	"name" text NOT NULL,
	"mode" "kiosk_mode" NOT NULL,
	"token_hash" text,
	"pairing_code" text,
	"pairing_expires" timestamp with time zone,
	"pairing_attempts" integer DEFAULT 0 NOT NULL,
	"last_seen" timestamp with time zone,
	"paired_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "menu_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booth_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price" integer NOT NULL,
	"description" text,
	"image_url" text,
	"is_sold_out" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "order" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booth_id" uuid NOT NULL,
	"kiosk_id" uuid,
	"service_date" date NOT NULL,
	"queue_number" integer NOT NULL,
	"total_amount" integer NOT NULL,
	"status" "order_status" DEFAULT 'PENDING' NOT NULL,
	"idempotency_key" text NOT NULL,
	"payer_memo" text,
	"payment_method" "payment_method" DEFAULT 'transfer' NOT NULL,
	"cash_received" integer,
	"change_amount" integer,
	"refund_amount" integer,
	"refund_done" boolean DEFAULT false NOT NULL,
	"cancel_reason" text,
	"cancelled_at" timestamp with time zone,
	"called_at" timestamp with time zone,
	"phone_enc" text,
	"notify_consent" boolean DEFAULT false NOT NULL,
	"notify_status" "notify_status" DEFAULT 'none' NOT NULL,
	"notified_at" timestamp with time zone,
	"notify_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "order_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booth_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"menu_item_id" uuid,
	"name_snapshot" text NOT NULL,
	"price_snapshot" integer NOT NULL,
	"quantity" integer NOT NULL,
	"subtotal" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "business_day" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booth_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opened_by" uuid,
	"opening_cash" integer DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"counted_cash" integer,
	"expected_cash" integer,
	"cash_note" text,
	"phone_purge_at" timestamp with time zone
);

CREATE TABLE IF NOT EXISTS "queue_counter" (
	"booth_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "notify_counter" (
	"booth_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"sent_count" integer DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booth_id" uuid,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" uuid,
	"before" jsonb,
	"after" jsonb,
	"reason" text,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "webhook_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text DEFAULT 'groble' NOT NULL,
	"event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"signature_ok" boolean NOT NULL,
	"processed_at" timestamp with time zone,
	"error" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- ── 외래 키 (기본 테이블 사이) ────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'account_booth_id_booth_id_fk') THEN
    ALTER TABLE "account" ADD CONSTRAINT "account_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_day_booth_id_booth_id_fk') THEN
    ALTER TABLE "business_day" ADD CONSTRAINT "business_day_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_day_opened_by_account_id_fk') THEN
    ALTER TABLE "business_day" ADD CONSTRAINT "business_day_opened_by_account_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_day_closed_by_account_id_fk') THEN
    ALTER TABLE "business_day" ADD CONSTRAINT "business_day_closed_by_account_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kiosk_booth_id_booth_id_fk') THEN
    ALTER TABLE "kiosk" ADD CONSTRAINT "kiosk_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'menu_item_booth_id_booth_id_fk') THEN
    ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notify_counter_booth_id_booth_id_fk') THEN
    ALTER TABLE "notify_counter" ADD CONSTRAINT "notify_counter_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_booth_id_booth_id_fk') THEN
    ALTER TABLE "order" ADD CONSTRAINT "order_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_kiosk_id_kiosk_id_fk') THEN
    ALTER TABLE "order" ADD CONSTRAINT "order_kiosk_id_kiosk_id_fk" FOREIGN KEY ("kiosk_id") REFERENCES "public"."kiosk"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_item_booth_id_booth_id_fk') THEN
    ALTER TABLE "order_item" ADD CONSTRAINT "order_item_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_item_order_id_order_id_fk') THEN
    ALTER TABLE "order_item" ADD CONSTRAINT "order_item_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_item_menu_item_id_menu_item_id_fk') THEN
    ALTER TABLE "order_item" ADD CONSTRAINT "order_item_menu_item_id_menu_item_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_item"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'queue_counter_booth_id_booth_id_fk') THEN
    ALTER TABLE "queue_counter" ADD CONSTRAINT "queue_counter_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'subscription_booth_id_booth_id_fk') THEN
    ALTER TABLE "subscription" ADD CONSTRAINT "subscription_booth_id_booth_id_fk" FOREIGN KEY ("booth_id") REFERENCES "public"."booth"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

-- ── 인덱스 ────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS "account_email_uq" ON "account" USING btree ("email");
CREATE INDEX IF NOT EXISTS "account_booth_idx" ON "account" USING btree ("booth_id");
CREATE INDEX IF NOT EXISTS "audit_booth_idx" ON "audit_log" USING btree ("booth_id","created_at");
CREATE INDEX IF NOT EXISTS "audit_actor_idx" ON "audit_log" USING btree ("actor_type","created_at");
CREATE INDEX IF NOT EXISTS "audit_auth_ip_idx" ON "audit_log" USING btree ("action","ip","created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "booth_slug_uq" ON "booth" USING btree ("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "booth_seller_ref_uq" ON "booth" USING btree ("seller_reference");
CREATE INDEX IF NOT EXISTS "booth_status_idx" ON "booth" USING btree ("status");
CREATE UNIQUE INDEX IF NOT EXISTS "business_day_date_uq" ON "business_day" USING btree ("booth_id","service_date");
CREATE UNIQUE INDEX IF NOT EXISTS "business_day_open_uq" ON "business_day" USING btree ("booth_id") WHERE closed_at is null;
CREATE INDEX IF NOT EXISTS "business_day_purge_idx" ON "business_day" USING btree ("phone_purge_at") WHERE phone_purge_at is not null;
CREATE INDEX IF NOT EXISTS "kiosk_booth_idx" ON "kiosk" USING btree ("booth_id");
CREATE UNIQUE INDEX IF NOT EXISTS "kiosk_pairing_uq" ON "kiosk" USING btree ("pairing_code");
CREATE INDEX IF NOT EXISTS "menu_booth_idx" ON "menu_item" USING btree ("booth_id","is_active","sort_order");
CREATE UNIQUE INDEX IF NOT EXISTS "notify_counter_pk" ON "notify_counter" USING btree ("booth_id","service_date");
CREATE UNIQUE INDEX IF NOT EXISTS "order_idem_uq" ON "order" USING btree ("booth_id","idempotency_key");
CREATE UNIQUE INDEX IF NOT EXISTS "order_queue_uq" ON "order" USING btree ("booth_id","service_date","queue_number");
CREATE INDEX IF NOT EXISTS "order_queue_idx" ON "order" USING btree ("booth_id","status","created_at");
CREATE INDEX IF NOT EXISTS "order_called_idx" ON "order" USING btree ("booth_id","called_at");
CREATE INDEX IF NOT EXISTS "order_item_order_idx" ON "order_item" USING btree ("booth_id","order_id");
CREATE UNIQUE INDEX IF NOT EXISTS "queue_counter_pk" ON "queue_counter" USING btree ("booth_id","service_date");
CREATE INDEX IF NOT EXISTS "subscription_booth_idx" ON "subscription" USING btree ("booth_id","status");
CREATE UNIQUE INDEX IF NOT EXISTS "webhook_event_uq" ON "webhook_event" USING btree ("provider","event_id");
CREATE INDEX IF NOT EXISTS "webhook_unprocessed_idx" ON "webhook_event" USING btree ("processed_at");
