/**
 * 요청한 쪽의 IP · 브라우저. 감사 기록과 IP 기준 제한에 쓴다.
 *
 * Vercel 은 x-forwarded-for 를 **자기가 덮어쓴다** — 손님이 헤더를 꾸며 넣어도
 * 첫 값은 Vercel 이 본 실제 IP 다. 로컬 개발 서버에는 없을 수 있다 (→ "unknown" 한 통).
 */
import { headers } from "next/headers";
import type { ClientMeta } from "./audit";

export async function clientMeta(): Promise<ClientMeta> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ip: forwarded || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  };
}
