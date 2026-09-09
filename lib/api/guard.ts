/**
 * API 공통 가드 — cron 인증 · 서명 검증.
 *
 * 시크릿이 설정돼 있지 않으면 **열어두지 않고 503 을 준다.**
 * 전화번호 파기 잡을 아무나 부를 수 있게 두는 것보다, 안 도는 편이 낫다.
 */
import { timingSafeEqual } from "node:crypto";

/** 길이가 달라도 안전하게 비교한다. 짧은 비교로 시크릿을 추측당하지 않게. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    // 길이가 달라도 같은 시간을 쓰도록 한 번은 비교한다
    timingSafeEqual(bufA, bufA);
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export type GuardResult = { ok: true } | { ok: false; status: 401 | 503; reason: string };

/**
 * Vercel Cron 인증.
 * Vercel 은 CRON_SECRET 이 설정돼 있으면 `Authorization: Bearer <secret>` 을 붙인다.
 * → docs/08-architecture.md §13.7
 */
export function checkCronAuth(req: Request): GuardResult {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return { ok: false, status: 503, reason: "CRON_SECRET 이 설정되지 않았습니다." };
  }
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token || !safeEqual(token, secret)) {
    return { ok: false, status: 401, reason: "인증에 실패했습니다." };
  }
  return { ok: true };
}

/** 가드 실패를 응답으로. 이유를 밖으로 흘리지 않는다. */
export function guardResponse(r: Extract<GuardResult, { ok: false }>): Response {
  return Response.json(
    { ok: false, error: r.status === 503 ? "unavailable" : "unauthorized" },
    { status: r.status },
  );
}
