import { createHmac, randomBytes } from "node:crypto";

export function adminConfigured() {
  return Boolean(process.env.DATABASE_URL && (process.env.ADMIN_SESSION_SECRET?.length ?? 0) >= 32 && (process.env.ENCRYPTION_KEY?.length ?? 0) >= 32);
}
export function hashAdminSecret(value: string, kind: "session" | "recovery") {
  const key = process.env.ADMIN_SESSION_SECRET;
  if (!key || key.length < 32) throw new Error("관리자 세션 키가 설정되지 않았습니다.");
  return createHmac("sha256", key).update(`boothbell.admin.${kind}:`).update(value).digest("hex");
}
export const newAdminToken = () => randomBytes(32).toString("base64url");
export const validAdminToken = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
export const normalizeRecovery = (value: string) => value.replace(/[ -]/g, "").toUpperCase();
export function newRecoveryCodes() {
  return Array.from({ length: 10 }, () => randomBytes(10).toString("hex").toUpperCase().match(/.{4}/g)!.join("-"));
}
