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

/** 실 DB 가 물려 있나. 더미 값(CI 빌드용)은 제외한다. */
export function hasRealDatabase(): boolean {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  // Explicit opt-in for an isolated local PostgreSQL, never a CI placeholder.
  if (["true", "1"].includes(process.env.TEST_LOCAL_DATABASE ?? "")) {
    try {
      const parsed = new URL(url);
      if (["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) && parsed.pathname !== "/ci") return true;
    } catch { return false; }
  }
  return !/localhost|127\.0\.0\.1|@ci\b/.test(url);
}
