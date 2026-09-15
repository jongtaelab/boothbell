/**
 * 공개 메타데이터(OG 이미지 등)의 기준 주소.
 * 우선순위는 비밀번호 재설정 링크(`lib/mail/password-reset.ts` appUrl)와 같다.
 * 단 메타데이터는 페이지를 막으면 안 되므로 throw 하지 않고 로컬 주소로 떨어진다.
 */
const FALLBACK = "http://localhost:3000";

export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.NEXT_PUBLIC_APP_URL?.trim();
  const vercelHost = env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_BRANCH_URL;
  const url = (explicit || (vercelHost ? `https://${vercelHost}` : "")).replace(/\/+$/, "");
  return /^https?:\/\/[^/?#]+$/.test(url) ? url : FALLBACK;
}
