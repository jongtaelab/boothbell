/**
 * DB 설정 — 빈 DB 도, 이미 운영 중인 DB 도 이 명령 하나로 맞춘다.
 *
 *   npm run db:setup                  아직 반영 안 된 SQL 을 순서대로 적용 → 정책(0001) → 권한(0002) → 검사
 *   npm run db:setup -- --baseline    기존 DB 에 처음 쓸 때 한 번: 이미 반영된 SQL 을 실행하지 않고 기록만 남긴다
 *   npm run db:setup -- --baseline=0009  0009 까지만 반영된 DB: 0009 이하는 기록만, 그 뒤(0010 …)는 실제로 적용한다
 *   npm run db:role                   앱 역할 비밀번호 설정 · BYPASSRLS 확인
 *
 * 순서 (2026-09-14 재구성 → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-14_DB_기초_재현/02_설계.md)
 *   1. 0000_migration_journal.sql      적용 이력 테이블 (항상, 멱등)
 *   2. 한 번만 적용하는 파일 — 이름 순   0000_base · 0000_role · 0003_auth … 0010 · 앞으로의 0011+
 *      파일마다 트랜잭션 하나. 성공하면 같은 트랜잭션에서 이력을 남긴다.
 *   3. 0001_rls.sql                     정책 — 매번 다시 적용 (DROP IF EXISTS + CREATE)
 *   4. 0002_app_role.sql                권한 — 매번 다시 적용. 2 에서 REVOKE 한 권한도 여기서 돌아온다
 *   5. 검사                             정책 수 · 정책 없는 테이블 · RLS 꺼짐 · FORCE 누락
 *
 * ★ 이미 반영된 파일의 내용이 바뀌면(checksum) 아무것도 실행하지 않고 멈춘다.
 *   적용된 SQL 은 고치지 않는다. 새 번호 파일로 쓴다.
 * ★ db:push(drizzle-kit)는 막아뒀다. RLS 가 걸린 DB 에 push 하면 정책을 전부 지우고 RLS 를 끈다.
 *   → docs/08-architecture.md §13.1.4
 * ★ 직접 연결(DIRECT_URL, 5432, 소유자)로 실행한다. 풀러로는 DDL 이 막힐 수 있다.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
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
const EXPECTED_POLICIES = 85; // 2026-09-15 booth_owner_delete 제거(W9-5) 80→79 · 운영 원장·보존 상태 3테이블×2 (C) →85

const DIR = join(process.cwd(), "drizzle");
const JOURNAL = "0000_migration_journal.sql";
/** 매번 다시 적용하는 파일. 순서가 중요하다 — 정책 다음에 권한. */
const REPEATABLE = ["0001_rls.sql", "0002_app_role.sql"];

const read = (name: string) => readFileSync(join(DIR, name), "utf8");
const checksum = (name: string) => createHash("sha256").update(readFileSync(join(DIR, name))).digest("hex");

/** 한 번만 적용하는 파일. 배열에 손으로 적지 않고 디렉터리에서 읽는다. */
const ONCE = readdirSync(DIR)
  .filter((name) => /^\d{4}_[\w-]+\.sql$/.test(name) && name !== JOURNAL && !REPEATABLE.includes(name))
  .sort();

/** `--baseline` 은 전부, `--baseline=0009` 는 번호 0009 이하만 "이미 반영됨" 으로 기록한다. */
const baselineArg = process.argv.find((a) => a === "--baseline" || a.startsWith("--baseline="));
const baseline = Boolean(baselineArg);
const baselineThrough = baselineArg?.includes("=") ? baselineArg.split("=")[1]! : null;
if (baselineThrough !== null && !/^\d{4}$/.test(baselineThrough)) {
  console.error("--baseline=NNNN 은 네 자리 번호여야 합니다. 예: npm run db:setup -- --baseline=0009");
  process.exit(1);
}
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });

type Row = { name: string; checksum: string; kind: string };

/**
 * 최상위 await 를 쓰지 않는다.
 * package.json 에 "type": "module" 이 없어서 tsx 가 이 파일을 CJS 로 컴파일하고,
 * CJS 에서는 최상위 await 가 지원되지 않아 스크립트가 아예 실행되지 않았다.
 * (2026.09.09 — 첫 실행에서 발견)
 */
async function main() {
  try {
    await sql.unsafe(read(JOURNAL));
    const recorded = new Map((await sql<Row[]>`SELECT name, checksum, kind FROM schema_migration`).map((r) => [r.name, r]));

    // 1) 반영된 파일이 바뀌지 않았는지 — 하나라도 바뀌었으면 아무것도 실행하지 않는다
    const changed = ONCE.filter((name) => recorded.has(name) && recorded.get(name)!.checksum !== checksum(name));
    if (changed.length > 0) {
      console.error(
        `이미 반영된 SQL 파일의 내용이 바뀌었습니다: ${changed.join(", ")}\n` +
        "   적용된 파일은 고치지 않습니다. 원래대로 되돌리고 바꿀 내용은 새 번호 파일로 쓰세요.",
      );
      process.exitCode = 1;
      return;
    }

    let pending = ONCE.filter((name) => !recorded.has(name));
    const hasBooth = (await sql<{ exists: boolean }[]>`SELECT to_regclass('public.booth') IS NOT NULL AS exists`)[0]?.exists === true;
    const onceRecorded = ONCE.some((name) => recorded.has(name));
    let baselined = 0;

    // 2) 기존 DB 판정
    if (baseline) {
      if (!hasBooth) {
        console.error("빈 DB 에는 --baseline 을 쓰지 않습니다. 옵션 없이 npm run db:setup 을 실행하세요.");
        process.exitCode = 1;
        return;
      }
      const toRecord = pending.filter((name) => baselineThrough === null || name.slice(0, 4) <= baselineThrough);
      for (const name of toRecord) {
        await sql`INSERT INTO schema_migration (name, checksum, kind) VALUES (${name}, ${checksum(name)}, 'baseline')`;
        console.log(`기록만 남깁니다 (baseline) … ${name}`);
      }
      baselined = toRecord.length;
      pending = pending.filter((name) => !toRecord.includes(name));
    } else if (hasBooth && !onceRecorded) {
      console.error(
        "이미 테이블이 있는데 적용 이력이 없습니다 (이 방식을 처음 쓰는 기존 DB).\n" +
        "   이 DB 에 어느 번호까지 반영돼 있는지 확인한 뒤 한 번만 실행하세요:\n" +
        "   전부 반영돼 있으면   npm run db:setup -- --baseline\n" +
        "   0009 까지만 있으면   npm run db:setup -- --baseline=0009   (0010 부터는 실제로 적용)",
      );
      process.exitCode = 1;
      return;
    }

    // 3) 아직 반영 안 된 파일을 순서대로 — 파일마다 트랜잭션 하나
    //    (--baseline=NNNN 이면 NNNN 뒤의 파일이 여기서 실제로 적용된다)
    for (const name of pending) {
      console.log(`적용합니다 … ${name}`);
      await sql.begin(async (tx) => {
        await tx.unsafe(read(name));
        await tx`INSERT INTO schema_migration (name, checksum, kind) VALUES (${name}, ${checksum(name)}, 'applied')`;
      });
    }
    const skipped = ONCE.length - pending.length - baselined;
    if (skipped > 0) console.log(`이미 반영된 파일 ${skipped}개는 건너뜁니다.`);

    // 4) 정책 → 권한은 매번 다시 적용한다
    for (const name of REPEATABLE) {
      console.log(`다시 적용합니다 … ${name}`);
      await sql.unsafe(read(name));
      await sql`
        INSERT INTO schema_migration (name, checksum, kind) VALUES (${name}, ${checksum(name)}, 'repeatable')
        ON CONFLICT (name) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = now()
      `;
    }

    // 5) 검사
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
    const tables = (await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'
    `)[0]?.count ?? 0;
    console.log(`테이블 ${tables}개 · 새로 적용 ${pending.length} · 기록만 ${baselined} · 건너뜀 ${skipped}`);
    console.log("이제 'npm run db:role' 로 앱 역할 비밀번호를 확인한 뒤 'npm run verify' 로 격리를 확인하세요.");
  } catch (e) {
    console.error("적용 실패:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main();
