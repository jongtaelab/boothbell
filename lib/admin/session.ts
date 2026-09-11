import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";

const COOKIE = "bb_admin";
const EIGHT_HOURS = 8 * 60 * 60;

function secret() { return process.env.ADMIN_SESSION_SECRET; }
function sign(payload: string) { const value = secret(); if (!value || value.length < 32) throw new Error("ADMIN_SESSION_SECRET is not configured"); return createHmac("sha256", value).update(payload).digest("base64url"); }
export function adminConfigured() { return Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD_HASH && process.env.ADMIN_TOTP_SECRET && secret()?.length && secret()!.length >= 32); }

export function adminId(): string {
  const hex = createHash("sha256").update(process.env.ADMIN_EMAIL ?? "unconfigured").digest("hex").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function setAdminCookie() {
  const payload = Buffer.from(JSON.stringify({ id: adminId(), exp: Math.floor(Date.now() / 1000) + EIGHT_HOURS })).toString("base64url");
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/admin", maxAge: EIGHT_HOURS });
}

export async function clearAdminCookie() { (await cookies()).delete(COOKIE); }

export const getAdminSession = cache(async (): Promise<{ id: string } | null> => {
  if (!adminConfigured()) return null;
  const raw = (await cookies()).get(COOKIE)?.value;
  const [payload, signature] = raw?.split(".") ?? [];
  if (!payload || !signature) return null;
  const expected = sign(payload);
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try { const parsed = JSON.parse(Buffer.from(payload, "base64url").toString()) as { id?: string; exp?: number }; return parsed.id === adminId() && Number(parsed.exp) > Date.now() / 1000 ? { id: parsed.id } : null; } catch { return null; }
});
