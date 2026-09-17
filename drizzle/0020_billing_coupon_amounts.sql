-- 그로블 쿠폰 결제 검증·원장 (2026-09-17)
-- 기존 checkout 행은 상품 스냅숏이 NULL이고 최대 할인액 0으로 남아 정상가 결제만 기존처럼 처리한다.
ALTER TABLE billing_checkout ADD COLUMN IF NOT EXISTS expected_content_id text;
ALTER TABLE billing_checkout ADD COLUMN IF NOT EXISTS expected_option_id text;
ALTER TABLE billing_checkout ADD COLUMN IF NOT EXISTS max_coupon_discount integer NOT NULL DEFAULT 0;

ALTER TABLE billing_transaction ADD COLUMN IF NOT EXISTS original_amount integer;
ALTER TABLE billing_transaction ADD COLUMN IF NOT EXISTS coupon_discount_amount integer;
ALTER TABLE billing_transaction ADD COLUMN IF NOT EXISTS option_discount_amount integer;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_checkout_expected_content_chk') THEN
    ALTER TABLE billing_checkout ADD CONSTRAINT billing_checkout_expected_content_chk
      CHECK (expected_content_id IS NULL OR length(expected_content_id) BETWEEN 1 AND 200) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_checkout_expected_option_chk') THEN
    ALTER TABLE billing_checkout ADD CONSTRAINT billing_checkout_expected_option_chk
      CHECK (expected_option_id IS NULL OR length(expected_option_id) BETWEEN 1 AND 200) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_checkout_max_coupon_chk') THEN
    ALTER TABLE billing_checkout ADD CONSTRAINT billing_checkout_max_coupon_chk
      CHECK (max_coupon_discount >= 0 AND max_coupon_discount <= expected_amount) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_transaction_original_amount_chk') THEN
    ALTER TABLE billing_transaction ADD CONSTRAINT billing_transaction_original_amount_chk
      CHECK (original_amount IS NULL OR (original_amount >= 0 AND original_amount <= 100000000)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_transaction_coupon_discount_chk') THEN
    ALTER TABLE billing_transaction ADD CONSTRAINT billing_transaction_coupon_discount_chk
      CHECK (coupon_discount_amount IS NULL OR (coupon_discount_amount >= 0 AND coupon_discount_amount <= 100000000)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_transaction_option_discount_chk') THEN
    ALTER TABLE billing_transaction ADD CONSTRAINT billing_transaction_option_discount_chk
      CHECK (option_discount_amount IS NULL OR (option_discount_amount >= 0 AND option_discount_amount <= 100000000)) NOT VALID;
  END IF;
END $$;
