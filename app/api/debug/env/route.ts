/**
 * ⚠️ 임시 진단 엔드포인트 — 원인 확인 후 삭제한다.
 *
 * Vercel 에 환경변수를 넣었는데 런타임에 안 보이는 원인을 찾기 위한 것.
 * **값은 절대 출력하지 않는다.** 이름이 있는지(true/false)와
 * 어느 배포·어느 커밋이 서비스 중인지만 돌려준다.
 *
 * Production 에서는 404 를 낸다. Preview 는 Vercel Authentication 뒤에 있다.
 */
export const dynamic = "force-dynamic";

const EXPECTED = [
  "DATABASE_URL", "DIRECT_URL", "DB_POOL_MAX",
  "ENCRYPTION_KEY", "SESSION_SECRET", "CRON_SECRET",
  "ALIGO_API_KEY", "GROBLE_WEBHOOK_SECRET", "NEXT_PUBLIC_APP_URL",
] as const;

export async function GET(): Promise<Response> {
  if (process.env.VERCEL_ENV === "production") {
    return new Response("Not Found", { status: 404 });
  }

  const present: Record<string, string> = {};
  for (const key of EXPECTED) {
    const v = process.env[key];
    present[key] = v === undefined ? "없음" : v === "" ? "빈 문자열" : `있음(${v.length}자)`;
  }

  return Response.json(
    {
      vercelEnv: process.env.VERCEL_ENV ?? "(없음)",
      region: process.env.VERCEL_REGION ?? "(없음)",
      commit: (process.env.VERCEL_GIT_COMMIT_SHA ?? "(없음)").slice(0, 7),
      branch: process.env.VERCEL_GIT_COMMIT_REF ?? "(없음)",
      env: present,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
