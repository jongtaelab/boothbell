/**
 * 관리자 운영 상태 점검 — 읽기 전용. `npm run admin:status`
 *
 * 출력하는 것: 대상 DB 종류 · 관리자 수(활성/비활성) · 미사용 복구 코드 수 · 살아 있는 관리자 세션 수.
 * 출력하지 않는 것: 이메일 · 비밀번호 해시 · TOTP · 복구 코드 · 세션 토큰 · 접속 문자열.
 *
 * 소유자 연결(DIRECT_URL)이 필요하다 — super_admin 계열 테이블은 앱 역할에 0행으로 보인다(RLS).
 * READ ONLY 트랜잭션으로 읽으므로 실수로도 쓰지 못한다.
 * → claude/docs/product/10-operations.md §10 관리자 운영
 */
import { existsSync } from "node:fs";
import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

/** 비밀번호를 빼고 대상만 사람이 읽을 수 있게 */
export function describeDbTarget(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "알 수 없는 주소";
  }
  const direct = url.hostname.match(/^db\.([a-z0-9]{20})\.supabase\.co$/);
  if (direct) return `Supabase ${direct[1]}`;
  const pooled = decodeURIComponent(url.username).match(/\.([a-z0-9]{20})$/);
  if (pooled && url.hostname.endsWith(".pooler.supabase.com")) return `Supabase ${pooled[1]} (풀러)`;
  return `${url.hostname}:${url.port || "5432"}/${url.pathname.replace(/^\//, "")}`;
}

export type AdminStatus = {
  admins: number;
  activeAdmins: number;
  unusedRecoveryCodes: number;
  liveSessions: number;
};

/** 복구 코드가 이만큼 아래로 남으면 회전하라고 알린다 (10개 발급 · 사용할 때마다 줄어든다) */
export const RECOVERY_CODE_WARN_BELOW = 5;

export function statusWarnings(s: AdminStatus): string[] {
  const out: string[] = [];
  if (s.admins === 0) out.push("관리자가 등록되지 않았습니다 — npm run admin:bootstrap (런북 §10.1)");
  if (s.admins > 0 && s.activeAdmins === 0) out.push("활성 관리자가 없습니다 — 모든 관리자가 비활성화 상태입니다 (런북 §10.4)");
  if (s.admins > 1) out.push("관리자가 2명 이상입니다 — 설계는 1명입니다 (런북 §10)");
  if (s.activeAdmins > 0 && s.unusedRecoveryCodes < RECOVERY_CODE_WARN_BELOW) {
    out.push(`미사용 복구 코드가 ${s.unusedRecoveryCodes}개입니다 — /admin/security 에서 전량 회전하세요 (런북 §10.2)`);
  }
  return out;
}

async function main() {
  const url = process.env.DIRECT_URL;
  if (!url) throw new Error("DIRECT_URL 필요");
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const status = await sql.begin("READ ONLY", async (tx) => {
      const [row] = await tx<{ admins: number; active_admins: number; unused_codes: number; live_sessions: number }[]>`
        SELECT
          (SELECT count(*) FROM super_admin)::int AS admins,
          (SELECT count(*) FROM super_admin WHERE disabled_at IS NULL)::int AS active_admins,
          (SELECT count(*) FROM admin_recovery_code c JOIN super_admin a ON a.id = c.admin_id
             WHERE c.used_at IS NULL AND a.disabled_at IS NULL)::int AS unused_codes,
          (SELECT count(*) FROM admin_session s JOIN super_admin a ON a.id = s.admin_id
             WHERE s.revoked_at IS NULL AND s.expires_at > now() AND a.disabled_at IS NULL)::int AS live_sessions
      `;
      return row!;
    });
    const s: AdminStatus = {
      admins: status.admins,
      activeAdmins: status.active_admins,
      unusedRecoveryCodes: status.unused_codes,
      liveSessions: status.live_sessions,
    };
    console.log(`대상: ${describeDbTarget(url)}`);
    console.log(`관리자: ${s.admins}명 (활성 ${s.activeAdmins} · 비활성 ${s.admins - s.activeAdmins})`);
    console.log(`미사용 복구 코드: ${s.unusedRecoveryCodes}개`);
    console.log(`살아 있는 관리자 세션: ${s.liveSessions}개`);
    const warnings = statusWarnings(s);
    for (const w of warnings) console.log(`⚠️ ${w}`);
    if (warnings.length === 0) console.log("이상 없음");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

if (process.argv[1]?.endsWith("admin-status.ts")) {
  main().catch(() => {
    // 접속 오류 메시지에 접속 문자열이 섞일 수 있어 원문을 출력하지 않는다
    console.error("관리자 상태 점검 실패. DIRECT_URL·네트워크·마이그레이션(0010) 적용 여부를 확인하세요.");
    process.exitCode = 1;
  });
}
