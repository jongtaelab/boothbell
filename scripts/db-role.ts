/**
 * 앱 전용 DB 역할 생성 · 권한 부여.
 *
 *   npm run db:role
 *
 * 왜 필요한가 —
 * Supabase 의 `postgres` 역할에는 BYPASSRLS 가 붙어 있어서 RLS 정책을 통째로
 * 무시한다. 앱이 그 역할로 붙으면 **정책이 37개든 격리가 없다.**
 * 그래서 BYPASSRLS 없는 별도 역할을 만들어 앱만 그걸로 붙게 한다.
 *   → drizzle/0002_app_role.sql · docs/08-architecture.md §13.2.1
 *
 * 실행 순서 : db:setup → db:role
 * 2026-09-14 부터 역할(drizzle/0000_role.sql)과 권한(0002)은 db:setup 이 이미 적용한다.
 * 이 스크립트는 0002 를 한 번 더 적용(멱등)하고 비밀번호를 설정·확인한다.
 * 접속은 DIRECT_URL(소유자 postgres)로 한다. 역할 생성에 권한이 필요하다.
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

const rawPassword = process.env.APP_DB_PASSWORD;
if (!rawPassword || rawPassword.length < 24) {
  console.error(
    "APP_DB_PASSWORD 가 없거나 너무 짧습니다(24자 이상).\n" +
    "  .env.local 에 넣으세요. 이 값은 DATABASE_URL 의 비밀번호와 같아야 합니다.",
  );
  process.exit(1);
}
const password: string = rawPassword;
const ROLE = "boothbell_app";

// 역할 암호만 바꾸고 앱 URL을 갱신하지 않아 서비스 연결을 끊는 실수를 막는다.
const appUrl = process.env.DATABASE_URL;
if (appUrl) {
  try {
    const parsed = new URL(appUrl);
    const appUser = decodeURIComponent(parsed.username).split(".")[0];
    if (appUser === ROLE && decodeURIComponent(parsed.password) !== password) {
      console.error("DATABASE_URL의 boothbell_app 비밀번호와 APP_DB_PASSWORD가 다릅니다. 변경을 중단합니다.");
      process.exit(1);
    }
  } catch {
    console.error("DATABASE_URL 형식이 올바르지 않습니다. 변경을 중단합니다.");
    process.exit(1);
  }
}

const sql = postgres(url, { max: 1, prepare: false });

async function main() {
  try {
    console.log(`${ROLE} 역할을 만들고 권한을 부여합니다…`);
    await sql.unsafe(readFileSync(join(process.cwd(), "drizzle", "0002_app_role.sql"), "utf8"));

    // 비밀번호는 SQL 파일에 넣지 않는다. 커밋되면 안 되기 때문이다.
    // 이 한 문장은 서버 로그에 남을 수 있다. Supabase 의 postgres 는 superuser 가
    // 아니라 log_statement 를 끌 수 없다. 개발용 DB 라 감수하고, 운영에 적용할 때는
    // 적용 후 비밀번호를 한 번 바꾸는 것을 권한다. → docs/08-architecture.md §13.2.1
    await sql.unsafe(`ALTER ROLE ${ROLE} WITH PASSWORD '${password.replace(/'/g, "''")}'`);

    const [r] = await sql<{ rolbypassrls: boolean; rolsuper: boolean; rolcanlogin: boolean }[]>`
      SELECT rolbypassrls, rolsuper, rolcanlogin FROM pg_roles WHERE rolname = ${ROLE}
    `;
    if (!r) {
      console.error(`${ROLE} 역할이 만들어지지 않았습니다.`);
      process.exitCode = 1;
      return;
    }
    console.log(`  로그인 가능 : ${r.rolcanlogin}`);
    console.log(`  BYPASSRLS   : ${r.rolbypassrls}  ${r.rolbypassrls ? "🔴 격리가 무력화됩니다" : "✅"}`);
    console.log(`  SUPERUSER   : ${r.rolsuper}  ${r.rolsuper ? "🔴" : "✅"}`);
    if (r.rolbypassrls || r.rolsuper || !r.rolcanlogin) {
      process.exitCode = 1;
      return;
    }

    const missing = await sql<{ tablename: string }[]>`
      SELECT t.tablename FROM pg_tables t
      WHERE t.schemaname = 'public'
        -- 적용 이력은 db:setup(소유자) 전용이라 앱 역할 권한을 일부러 회수했다 (0002)
        AND t.tablename <> 'schema_migration'
        AND NOT has_table_privilege(${ROLE}, format('%I.%I', t.schemaname, t.tablename), 'SELECT')
    `;
    if (missing.length > 0) {
      console.error(`SELECT 권한이 없는 테이블: ${missing.map((m) => m.tablename).join(", ")}`);
      process.exitCode = 1;
      return;
    }

    console.log(`\n완료. DATABASE_URL 의 사용자를 ${ROLE} 로 바꾸세요.`);
    console.log("그다음 격리가 실제로 막히는지 반드시 확인하세요. → docs/08-architecture.md §13.4");
  } catch (e) {
    console.error("적용 실패:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main();
