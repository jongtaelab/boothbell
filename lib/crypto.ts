/**
 * 애플리케이션 레벨 암호화.
 * 계좌번호와 전화번호는 평문으로 저장하지 않는다.
 *
 * 전화번호는 마감 후 7일에 지운다 (business_day.phone_purge_at). 로그·오류 메시지에 절대 남기지 않는다.
 * → docs/05-data-model.md §4.10 · docs/11-legal-privacy.md
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const ALGO = "aes-256-gcm";

function key(): Buffer {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret || secret.length < 32) {
    throw new Error(
      "ENCRYPTION_KEY 가 없거나 너무 짧습니다(32자 이상). " +
      "`openssl rand -base64 32` 로 만들어 .env.local 에 넣어 주세요.",
    );
  }
  return scryptSync(secret, "boothbell.v1", 32);
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv(ALGO, key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function decrypt(payload: string): string {
  const [iv, tag, data] = payload.split(".");
  if (!iv || !tag || !data) throw new Error("암호문 형식이 올바르지 않습니다.");
  const d = createDecipheriv(ALGO, key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}

/** 화면에 보여줄 계좌 마스킹. 원본을 그대로 띄우지 않는다. */
export function maskAccount(accountNumber: string): string {
  const digits = accountNumber.replace(/\D/g, "");
  if (digits.length <= 6) return "*".repeat(digits.length);
  return `${digits.slice(0, 6)}-**-****${digits.slice(-2)}`;
}
