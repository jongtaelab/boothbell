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
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL 또는 DATABASE_URL 이 필요합니다. .env.local 을 확인하세요.");
  process.exit(1);
}

const sqlFile = join(process.cwd(), "drizzle", "0001_rls.sql");
const script = readFileSync(sqlFile, "utf8");

const sql = postgres(url, { max: 1, prepare: false });

try {
  console.log("RLS 정책을 적용합니다…");
  await sql.unsafe(script);
  const rows = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM pg_policies WHERE schemaname = 'public'
  `;
  console.log(`완료. 정책 ${rows[0]?.count ?? 0}개가 적용되어 있습니다.`);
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
  console.log("이제 'npm test' 로 격리가 실제로 막히는지 확인하세요.");
} catch (e) {
  console.error("적용 실패:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await sql.end();
}
