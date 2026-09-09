/**
 * DB 초기 설정 — 스키마 적용 후 RLS 정책을 넣는다.
 *
 *   npm run db:push      스키마(테이블) 적용
 *   npm run db:setup     RLS 정책 적용   ← 이 스크립트
 *
 * RLS 는 직접 연결(DIRECT_URL, 5432)로 넣는다. 풀러로는 DDL 이 막힐 수 있다.
 *
 * 정책이 있어야 하는 테이블 (하나라도 빠지면 그 테이블은 격리가 없다):
 *   booth · account · subscription · kiosk · menu_item · order · order_item
 *   business_day · queue_counter · notify_counter · audit_log · webhook_event
 *
 * 0001_rls.sql 은 각 CREATE POLICY 앞에 DROP POLICY IF EXISTS 를 둬서
 * 몇 번을 돌려도 같은 결과가 되게 해놨다. 정책을 고치고 다시 돌려도 된다.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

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
const EXPECTED_POLICIES = 37;

const sqlFile = join(process.cwd(), "drizzle", "0001_rls.sql");
const script = readFileSync(sqlFile, "utf8");

const sql = postgres(url, { max: 1, prepare: false });

/**
 * 최상위 await 를 쓰지 않는다.
 * package.json 에 "type": "module" 이 없어서 tsx 가 이 파일을 CJS 로 컴파일하고,
 * CJS 에서는 최상위 await 가 지원되지 않아 스크립트가 아예 실행되지 않았다.
 * (2026.09.09 — 첫 실행에서 발견)
 */
async function main() {
  try {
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
        AND t.tablename IN ('booth','account','subscription','kiosk','menu_item','order','order_item',
                            'business_day','queue_counter','notify_counter','audit_log','webhook_event')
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
    console.log("이제 'npm test' 로 격리가 실제로 막히는지 확인하세요.");
  } catch (e) {
    console.error("적용 실패:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main();
