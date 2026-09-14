/**
 * DB 설정 — 추가 테이블(DDL)을 만들고 RLS 정책을 넣는다.
 *
 *   npm run db:setup     0003~0010 수동 DDL → 0001_rls.sql(정책)   ← 이 스크립트
 *   npm run db:role      0002_app_role.sql(앱 역할 · 권한)
 *
 * ★ db:push(drizzle-kit)는 막아뒀다. RLS 가 걸린 DB 에 push 하면 drizzle-kit 이
 *   schema.ts 에 없는 정책을 전부 지우고 RLS 를 끈다. → docs/08-architecture.md §13.1.4
 *   새 테이블은 drizzle/0003_auth.sql 처럼 SQL 로 직접 쓰고 DDL_FILES 에 넣는다.
 *
 * RLS 는 직접 연결(DIRECT_URL, 5432)로 넣는다. 풀러로는 DDL 이 막힐 수 있다.
 *
 * public 스키마의 **모든 테이블**에 정책이 있어야 한다. 하나라도 빠지면 그 테이블은
 * 격리가 없다 (RLS 가 켜져 있으면 전부 차단 = 고장, 꺼져 있으면 전부 열림 = 유출).
 *
 * 0001_rls.sql 은 각 CREATE POLICY 앞에 DROP POLICY IF EXISTS 를 둬서
 * 몇 번을 돌려도 같은 결과가 되게 해놨다. 정책을 고치고 다시 돌려도 된다.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

// Next.js 밖에서 실행되는 tsx 스크립트는 .env.local 을 자동으로 읽지 않는다.
// 이미 주입된 환경 변수는 Node가 덮어쓰지 않으므로 CI/운영 실행도 그대로 유지된다.
const localEnv = join(process.cwd(), ".env.local");
if (existsSync(localEnv)) process.loadEnvFile(localEnv);

// `??` 가 아니라 `||` 다. DIRECT_URL 이 빈 문자열이면 폴백이 안 걸린다.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL 또는 DATABASE_URL 이 필요합니다. .env.local 을 확인하세요.");
  process.exit(1);
}

/**
 * 기대하는 정책 수. drizzle/0001_rls.sql 의 CREATE POLICY 개수와 같아야 한다.
 *   grep -c "^CREATE POLICY" drizzle/0001_rls.sql
 * 정책을 추가·삭제하면 이 숫자도 같이 고친다. → docs/08-architecture.md §13.3
 */
const EXPECTED_POLICIES = 79;

/** 정책보다 먼저 돌리는 DDL. 정책이 붙을 테이블이 먼저 있어야 한다. */
const DDL_FILES = ["0003_auth.sql", "0004_withdrawal.sql", "0005_kiosk_pairing.sql", "0006_team_invite.sql", "0007_backend_hardening.sql", "0008_email_verification.sql", "0009_notification_outbox.sql", "0010_superadmin.sql"];

const read = (name: string) => readFileSync(join(process.cwd(), "drizzle", name), "utf8");
const script = read("0001_rls.sql");

const sql = postgres(url, { max: 1, prepare: false });

/**
 * 최상위 await 를 쓰지 않는다.
 * package.json 에 "type": "module" 이 없어서 tsx 가 이 파일을 CJS 로 컴파일하고,
 * CJS 에서는 최상위 await 가 지원되지 않아 스크립트가 아예 실행되지 않았다.
 * (2026.09.09 — 첫 실행에서 발견)
 */
async function main() {
  try {
    for (const file of DDL_FILES) {
      console.log(`테이블을 적용합니다… (${file})`);
      await sql.unsafe(read(file));
    }
    console.log("RLS 정책을 적용합니다…");
    await sql.unsafe(script);
    const rows = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM pg_policies WHERE schemaname = 'public'
    `;
    const applied = rows[0]?.count ?? 0;
    console.log(`완료. 정책 ${applied}개가 적용되어 있습니다.`);
    if (applied !== EXPECTED_POLICIES) {
      console.warn(
        `⚠️  기대한 정책 수는 ${EXPECTED_POLICIES}개인데 ${applied}개입니다.\n` +
        "   0001_rls.sql 을 고쳤다면 이 파일의 EXPECTED_POLICIES 도 함께 고치세요.\n" +
        "   숫자가 안 맞은 채로 두면 이 검증은 아무것도 못 잡습니다.",
      );
      process.exitCode = 1;
    }
    const missing = await sql<{ tablename: string }[]>`
      SELECT t.tablename FROM pg_tables t
      WHERE t.schemaname = 'public'
        AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.tablename)
    `;
    if (missing.length > 0) {
      console.error(`정책이 없는 테이블: ${missing.map((m) => m.tablename).join(", ")}`);
      process.exitCode = 1;
    }
    const rlsOff = await sql<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND NOT rowsecurity
    `;
    if (rlsOff.length > 0) {
      console.error(`RLS 가 꺼진 테이블: ${rlsOff.map((r) => r.tablename).join(", ")}`);
      process.exitCode = 1;
    }
    // FORCE 가 없으면 테이블 소유자에게는 정책이 적용되지 않는다.
    const notForced = await sql<{ relname: string }[]>`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relforcerowsecurity
    `;
    if (notForced.length > 0) {
      console.error(`FORCE RLS 가 빠진 테이블: ${notForced.map((r) => r.relname).join(", ")}`);
      process.exitCode = 1;
    }
    console.log("이제 'npm run db:role' 로 앱 역할 권한을 적용한 뒤 'npm run verify' 로 격리를 확인하세요.");
  } catch (e) {
    console.error("적용 실패:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main();
