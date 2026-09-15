/**
 * 스키마 드리프트 — lib/db/schema.ts 와 실제 DB 가 같은가 (실 DB).
 *
 * ★ 왜 필요한가 (2026-09-14)
 *   기본 테이블은 한때 drizzle-kit push 로 만들어졌고, 나머지는 손으로 쓴 SQL 이 만든다.
 *   코드(schema.ts)와 DB 가 조용히 어긋나면 쿼리가 운영에서야 터진다
 *   (예: 개발 DB 에 0010 이 빠져 booth.suspended_from 이 없던 사고).
 *   예전 검사는 session · password_reset 두 테이블만 봤다.
 *
 * 무엇을 보나: 테이블 존재 · 컬럼 이름 · 타입 · NULL 허용 · schema.ts 에 선언한 인덱스 이름.
 * 소유자 연결(DIRECT_URL)로 읽는다 — 앱 역할은 권한을 뺀 테이블(schema_migration)의 컬럼을 못 본다.
 */
import { afterAll, describe, expect, it } from "vitest";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { hasOwnerDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();

type DbColumn = { table_name: string; column_name: string; data_type: string; udt_name: string; is_nullable: "YES" | "NO" };

/** drizzle 의 SQL 타입 이름을 information_schema 표기로 맞춘다 */
function normalizeCodeType(sqlType: string): string {
  return sqlType.replace(/\(\d+(,\s*\d+)?\)$/, "");
}

describe.skipIf(!hasOwnerDatabase())("스키마 드리프트 — 실 DB", { timeout: 30_000 }, () => {
  let owner: import("postgres").Sql;

  afterAll(async () => {
    await owner?.end({ timeout: 5 });
  });

  it("schema.ts 의 모든 테이블·컬럼·인덱스가 DB 와 같다", async () => {
    const postgres = (await import("postgres")).default;
    owner = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false });
    const { schema } = await import("@/lib/db/schema");

    const columns = await owner<DbColumn[]>`
      SELECT table_name, column_name, data_type, udt_name, is_nullable
      FROM information_schema.columns WHERE table_schema = 'public'
    `;
    const indexes = await owner<{ tablename: string; indexname: string; indexdef: string }[]>`
      SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'
    `;
    const uniques = await owner<{ table_name: string; conname: string }[]>`
      SELECT c.conrelid::regclass::text AS table_name, c.conname
      FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = 'public' AND c.contype = 'u'
    `;

    const problems: string[] = [];
    for (const table of Object.values(schema) as PgTable[]) {
      const config = getTableConfig(table);
      const dbCols = new Map(columns.filter((c) => c.table_name === config.name).map((c) => [c.column_name, c]));
      if (dbCols.size === 0) {
        problems.push(`${config.name}: DB 에 테이블이 없다`);
        continue;
      }
      const codeNames = new Set(config.columns.map((c) => c.name));
      for (const column of config.columns) {
        const db = dbCols.get(column.name);
        if (!db) {
          problems.push(`${config.name}.${column.name}: DB 에 컬럼이 없다`);
          continue;
        }
        const dbType = db.data_type === "USER-DEFINED" ? db.udt_name : db.data_type;
        const codeType = normalizeCodeType(column.getSQLType());
        if (dbType !== codeType) problems.push(`${config.name}.${column.name}: 타입 코드=${codeType} DB=${dbType}`);
        const dbNotNull = db.is_nullable === "NO";
        if (dbNotNull !== column.notNull) problems.push(`${config.name}.${column.name}: NOT NULL 코드=${column.notNull} DB=${dbNotNull}`);
      }
      for (const name of dbCols.keys()) {
        if (!codeNames.has(name)) problems.push(`${config.name}.${name}: schema.ts 에 없는 컬럼이 DB 에 있다`);
      }
      const dbIndexes = new Map(indexes.filter((i) => i.tablename === config.name).map((i) => [i.indexname, i.indexdef]));
      for (const index of config.indexes) {
        const name = index.config.name;
        if (!name) continue;
        const def = dbIndexes.get(name);
        if (def === undefined) {
          problems.push(`${config.name}: 인덱스 ${name} 이 DB 에 없다`);
          continue;
        }
        // 부분 인덱스 여부까지 같아야 한다 — 조건이 빠지면 고유 제약이 테이블 전체로 넓어진다 (2026-09-15)
        const codePartial = Boolean(index.config.where);
        const dbPartial = / WHERE /i.test(def);
        if (codePartial !== dbPartial) problems.push(`${config.name}: 인덱스 ${name} 부분 조건 코드=${codePartial} DB=${dbPartial}`);
        if (index.config.unique !== /^CREATE UNIQUE INDEX/i.test(def)) problems.push(`${config.name}: 인덱스 ${name} UNIQUE 코드=${index.config.unique} DB=${!index.config.unique}`);
      }
      const dbUniques = new Set(uniques.filter((u) => u.table_name.replace(/"/g, "") === config.name).map((u) => u.conname));
      const codeUniques = [
        ...config.columns.filter((c) => c.isUnique && c.uniqueName).map((c) => c.uniqueName!),
        ...config.uniqueConstraints.map((u) => u.getName()).filter((name): name is string => Boolean(name)),
      ];
      for (const name of codeUniques) {
        if (!dbUniques.has(name)) problems.push(`${config.name}: 고유 제약 ${name} 이 DB 에 없다`);
      }
    }

    expect(problems, `schema.ts 와 DB 가 다릅니다:\n  ${problems.join("\n  ")}`).toEqual([]);
  });
});
