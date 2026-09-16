/**
 * 저장소 SQL 의 사실 — db:setup(적용)과 db:status · restore-verify(읽기 전용 검사)가 같은 기준을 쓴다.
 * DB 연결은 여기서 만들지 않는다.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * 기대하는 정책 수. drizzle/0001_rls.sql 의 CREATE POLICY 개수와 같아야 한다.
 *   grep -c "^CREATE POLICY" drizzle/0001_rls.sql
 * 정책을 추가·삭제하면 이 숫자도 같이 고친다. → docs/08-architecture.md §13.3
 * 2026-09-15 booth_owner_delete 제거(W9-5) 80→79 · 운영 원장·보존 상태 3테이블×2 (C) →85
 * 2026-09-16 관리자 이메일 코드 1 (0015) →86 · 결제 원장 10 (0016) →96 · 가입 이메일 코드 1 (0017) →97
 */
export const EXPECTED_POLICIES = 97;

export const MIGRATION_DIR = join(process.cwd(), "drizzle");
export const JOURNAL = "0000_migration_journal.sql";
/** 매번 다시 적용하는 파일. 순서가 중요하다 — 정책 다음에 권한. */
export const REPEATABLE = ["0001_rls.sql", "0002_app_role.sql"];

export const readMigration = (name: string) => readFileSync(join(MIGRATION_DIR, name), "utf8");
export const migrationChecksum = (name: string) => createHash("sha256").update(readFileSync(join(MIGRATION_DIR, name))).digest("hex");

/** 한 번만 적용하는 파일. 배열에 손으로 적지 않고 디렉터리에서 읽는다. */
export function onceMigrations(): string[] {
  return readdirSync(MIGRATION_DIR)
    .filter((name) => /^\d{4}_[\w-]+\.sql$/.test(name) && name !== JOURNAL && !REPEATABLE.includes(name))
    .sort();
}

export type RecordedMigration = { name: string; checksum: string; kind: string };

/** 적용 이력과 저장소 파일을 대조한다 — 아직 안 반영된 것 · 반영 뒤 바뀐 것 */
export function compareMigrations(recorded: RecordedMigration[]): { pending: string[]; changed: string[] } {
  const byName = new Map(recorded.map((r) => [r.name, r]));
  const once = onceMigrations();
  return {
    pending: once.filter((name) => !byName.has(name)),
    changed: once.filter((name) => byName.has(name) && byName.get(name)!.checksum !== migrationChecksum(name)),
  };
}
