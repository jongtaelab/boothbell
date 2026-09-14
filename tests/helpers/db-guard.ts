/**
 * 실 DB 테스트가 붙어도 되는 DB 인지 판정한다. (순수 함수 — 단위 테스트 대상)
 *
 * ★ 왜 필요한가
 *   실 DB 테스트는 소유자 연결(DIRECT_URL)로 행을 넣고 지우고, 일부는 audit_log 에 트리거를 만든다.
 *   예전에는 "localhost 가 아니면 실 DB" 로 판정해서 .env.local 이 가리키는 원격 DB 는 무엇이든 대상이 됐다.
 *   주소를 운영으로 바꾸면 운영 DB 에서도 돌았다.
 *
 * 규칙
 *   1. Vercel 환경이거나 NODE_ENV=production 이면 거부
 *   2. 로컬 주소는 TEST_LOCAL_DATABASE=true 일 때만 허용 (CI 자리표시 `/ci` 는 거부)
 *   3. 원격 주소는 Supabase 프로젝트 ID 가 TEST_DB_ALLOWED_REFS 에 있을 때만 허용
 *   4. DIRECT_URL 이 있으면 DATABASE_URL 과 같은 프로젝트여야 한다
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export type DbTarget =
  | { kind: "local"; database: string }
  | { kind: "supabase"; ref: string }
  | { kind: "unknown" };

/** 접속 문자열에서 대상을 읽는다. 값(비밀번호)은 돌려주지 않는다. */
export function describeTarget(raw: string | undefined): DbTarget | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { kind: "unknown" };
  }
  if (LOCAL_HOSTS.has(url.hostname)) return { kind: "local", database: url.pathname.replace(/^\//, "") };
  const direct = url.hostname.match(/^db\.([a-z0-9]{20})\.supabase\.co$/);
  if (direct?.[1]) return { kind: "supabase", ref: direct[1] };
  // Supavisor 풀러: 사용자 이름이 `<역할>.<프로젝트ID>`
  const pooled = decodeURIComponent(url.username).match(/\.([a-z0-9]{20})$/);
  if (pooled?.[1] && url.hostname.endsWith(".pooler.supabase.com")) return { kind: "supabase", ref: pooled[1] };
  return { kind: "unknown" };
}

export type GuardEnv = {
  DATABASE_URL?: string;
  DIRECT_URL?: string;
  TEST_DB_ALLOWED_REFS?: string;
  TEST_LOCAL_DATABASE?: string;
  VERCEL_ENV?: string;
  NODE_ENV?: string;
};

export type GuardDecision = { allowed: true } | { allowed: false; reason: string };

function sameTarget(a: DbTarget, b: DbTarget): boolean {
  if (a.kind === "supabase" && b.kind === "supabase") return a.ref === b.ref;
  return a.kind === "local" && b.kind === "local";
}

export function decideTestDatabase(env: GuardEnv): GuardDecision {
  if (env.VERCEL_ENV || env.NODE_ENV === "production") {
    return { allowed: false, reason: "배포 환경에서는 실 DB 테스트를 돌리지 않습니다" };
  }
  const app = describeTarget(env.DATABASE_URL);
  if (!app) return { allowed: false, reason: "DATABASE_URL 이 없습니다" };

  if (app.kind === "local") {
    if (!["true", "1"].includes(env.TEST_LOCAL_DATABASE ?? "")) {
      return { allowed: false, reason: "로컬 DB 는 TEST_LOCAL_DATABASE=true 일 때만 씁니다" };
    }
    if (app.database === "ci") return { allowed: false, reason: "CI 자리표시 주소입니다" };
  } else if (app.kind === "supabase") {
    const allowed = (env.TEST_DB_ALLOWED_REFS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!allowed.includes(app.ref)) {
      return { allowed: false, reason: "DATABASE_URL 의 프로젝트가 TEST_DB_ALLOWED_REFS 에 없습니다" };
    }
  } else {
    return { allowed: false, reason: "DATABASE_URL 의 대상을 식별할 수 없습니다" };
  }

  const owner = describeTarget(env.DIRECT_URL);
  if (owner && !sameTarget(app, owner)) {
    return { allowed: false, reason: "DIRECT_URL 이 DATABASE_URL 과 다른 DB 를 가리킵니다" };
  }
  return { allowed: true };
}
