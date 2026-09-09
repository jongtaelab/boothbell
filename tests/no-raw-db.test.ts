/**
 * ★ 병합 차단 테스트.
 *
 * 부스 데이터에 닿는 코드가 withBooth() 밖에서 db 를 직접 쓰면 격리가 깨진다.
 * RLS 컨텍스트가 없는 커넥션에서는 정책이 booth_id 를 비교할 값을 못 찾아
 * "조용히" 잘못된 결과를 낼 수 있다. 그래서 소스에서 직접 막는다.
 *
 * → docs/04-tenancy-security.md §3.2 · lib/db/tx.ts
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SCAN = ["app", "lib", "components"];
/** db 를 직접 만져도 되는 곳 — 여기 외에는 허용하지 않는다 */
const ALLOW = new Set([
  "lib/db/client.ts",
  "lib/db/tx.ts",
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

const files = SCAN.flatMap((d) => {
  try { return walk(join(ROOT, d)); } catch { return []; }
});

describe("부스 격리 — 소스 규칙", () => {
  it("withBooth() 밖에서 db 를 직접 쓰지 않는다", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(ROOT, file);
      if (ALLOW.has(rel)) continue;
      const src = readFileSync(file, "utf8");
      // `db.` 로 시작하는 직접 접근 (주석 제외)
      const hit = src.split("\n").some((line, i) => {
        const l = line.trim();
        if (l.startsWith("//") || l.startsWith("*") || l.startsWith("/*")) return false;
        // `db.select(...)` 와 `getDb().select(...)` 를 모두 잡는다.
        // 2026.09.09 커넥션을 지연 생성으로 바꾸면서 호출 형태가 하나 늘었다.
        return /(\bdb|getDb\(\))\s*\.\s*(select|insert|update|delete|execute|transaction)\b/.test(l);
      });
      if (hit) offenders.push(rel);
    }
    expect(offenders, `withBooth() 를 거치지 않고 db 를 직접 씁니다:\n  ${offenders.join("\n  ")}`).toEqual([]);
  });

  it("저장소 함수는 booth_id 를 인자로 받지 않는다", () => {
    // 컨텍스트가 이미 부스를 정한다. 인자로 받으면 남의 부스 id 를 넘길 수 있다.
    const repoDir = join(ROOT, "lib/db/repo");
    const offenders: string[] = [];
    for (const file of walk(repoDir)) {
      const src = readFileSync(file, "utf8");
      // createOrder 는 INSERT 시 booth_id 컬럼이 필요해 예외
      if (/export async function (?!createOrder)\w+\([^)]*\bboothId\s*:/s.test(src)) {
        offenders.push(relative(ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("전화번호를 로그에 남기지 않는다", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (/console\.(log|error|warn)\([^)]*\b(phone|phoneEnc|전화번호)\b/i.test(src)) {
        offenders.push(relative(ROOT, file));
      }
    }
    expect(offenders, "전화번호가 로그에 남습니다").toEqual([]);
  });
});
