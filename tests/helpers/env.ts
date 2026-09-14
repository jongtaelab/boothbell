/**
 * .env.local 을 process.env 로 읽는다.
 *
 * vitest 는 .env 를 자동으로 읽지 않는다. 격리 테스트는 실 DB 가 있어야 도는데
 * 그 연결 정보가 .env.local 에만 있다.
 *
 * 값을 덮어쓰지 않는다 — 이미 환경에 있으면 그쪽이 우선이다(CI 대응).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function loadEnvLocal(): void {
  const file = join(process.cwd(), ".env.local");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.trim().match(/^([A-Z_][A-Z0-9_]*)\s*=\s*"?(.*?)"?$/);
    if (!m) continue;
    const [, key, value] = m;
    if (key && value && process.env[key] === undefined) process.env[key] = value;
  }
}

/**
 * 실 DB 테스트를 돌려도 되나.
 * 판정은 vitest setupFile(`tests/helpers/db-env.ts`)이 한 번 내린다 → `tests/helpers/db-guard.ts`.
 * 허용되지 않으면 DATABASE_URL 이 빈 문자열이 되어 여기서 false 다.
 */
export function hasRealDatabase(): boolean {
  return process.env.TEST_DB_GUARD === "ok" && !!process.env.DATABASE_URL;
}

/** 소유자 연결(DIRECT_URL)로 준비·정리까지 하는 테스트용. */
export function hasOwnerDatabase(): boolean {
  return hasRealDatabase() && !!process.env.DIRECT_URL;
}

/**
 * audit_log 에 트리거를 만들었다 지우는 테스트용.
 * CREATE TRIGGER 는 audit_log 에 잠금을 걸어 공유 DB 의 감사 기록을 잠시 막고,
 * 중간에 죽으면 트리거가 남는다. 일회용 DB 에서만 TEST_ALLOW_DDL=true 로 켠다.
 */
export function allowDdl(): boolean {
  return process.env.TEST_ALLOW_DDL === "true";
}
