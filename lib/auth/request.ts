/**
 * 요청한 쪽의 IP · 브라우저. 감사 기록과 IP 기준 제한에 쓴다.
 *
 * Vercel 은 x-forwarded-for 를 **자기가 덮어쓴다** — 손님이 헤더를 꾸며 넣어도
 * 첫 값은 Vercel 이 본 실제 IP 다. 로컬 개발 서버에는 없을 수 있다 (→ "unknown" 한 통).
 *
 * ★ 이 믿음은 Vercel 에 배포할 때만 성립한다 (W9-13 · 2026-09-15 명시).
 *   Vercel 밖(자체 서버·다른 플랫폼)에 두면 누구나 x-forwarded-for 를 넣어 IP 기준 로그인 제한과
 *   관리자 로그인 제한(15분 5회)을 IP 를 바꿔 가며 우회할 수 있다. 그때는 그 플랫폼이 보증하는 헤더
 *   (예: 신뢰하는 프록시가 덮어쓰는 헤더)로 바꾼다. → docs/08-architecture.md 배포 전제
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
