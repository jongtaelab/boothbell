/**
 * 구조 규칙 — 소스를 읽어 새 위반을 막는다. DB 없이 CI 에서 돈다.
 *
 * 기존 위반은 tests/architecture.allow.json 에 있다. 새 위반은 실패하고,
 * 목록에 있는데 이미 고쳐진 항목도 실패한다(목록을 줄이라는 뜻). 목록은 줄어들기만 한다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-14_전체_구조_검토/01_진단.md
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import allow from "./architecture.allow.json";

const ROOT = process.cwd();

function walk(dir: string, match: (name: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, match, out);
    else if (match(name)) out.push(relative(ROOT, p));
  }
  return out;
}

const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const codeOnly = (src: string) =>
  src.split("\n").filter((line) => {
    const l = line.trim();
    return !(l.startsWith("//") || l.startsWith("*") || l.startsWith("/*"));
  }).join("\n");

/** 허용 목록과 실제 위반을 비교한다. 새 위반·고쳐졌는데 남은 항목 둘 다 실패. */
function expectMatchesAllowList(actual: string[], allowed: string[], rule: string) {
  const extra = actual.filter((f) => !allowed.includes(f));
  const stale = allowed.filter((f) => !actual.includes(f));
  expect(extra, `[${rule}] 새 위반입니다:\n  ${extra.join("\n  ")}`).toEqual([]);
  expect(stale, `[${rule}] 고쳐졌으니 tests/architecture.allow.json 에서 지우세요:\n  ${stale.join("\n  ")}`).toEqual([]);
}

/** 파일별 개수 상한. 늘면 실패, 줄면 상한을 줄이라고 실패. */
function expectCountsMatchAllowList(actual: Record<string, number>, allowed: Record<string, number>, rule: string) {
  const problems: string[] = [];
  for (const [file, n] of Object.entries(actual)) {
    const limit = allowed[file];
    if (limit === undefined) problems.push(`${file}: 새 위반 ${n}개`);
    else if (n > limit) problems.push(`${file}: ${limit}개 → ${n}개로 늘었습니다`);
    else if (n < limit) problems.push(`${file}: ${n}개로 줄었으니 허용 목록도 ${n} 으로 줄이세요`);
  }
  for (const file of Object.keys(allowed)) {
    if (!(file in actual)) problems.push(`${file}: 위반이 없어졌으니 허용 목록에서 지우세요`);
  }
  expect(problems, `[${rule}]\n  ${problems.join("\n  ")}`).toEqual([]);
}

describe("구조 규칙", () => {
  it("화면·라우트는 저장소를 직접 부르지 않는다", () => {
    const entry = walk(join(ROOT, "app"), (n) => /^(page|layout)\.tsx$|^route\.ts$/.test(n));
    const actual = entry.filter((rel) => /^import (?!type\b)[^;]*from ["']@\/lib\/db\/repo/m.test(read(rel))).sort();
    expectMatchesAllowList(actual, allow.pageImportsRepo.files, "pageImportsRepo");
  });

  it("저장소 모양의 파일은 boothId 를 인자로 받지 않는다", () => {
    const repos = walk(join(ROOT, "lib"), (n) => /repo.*\.ts$/.test(n) && n !== "index.ts")
      .filter((rel) => !rel.startsWith("lib/db/repo/")); // lib/db/repo 는 no-raw-db.test.ts 가 예외 없이 막는다
    const actual = repos.filter((rel) => /export async function \w+\([^)]*\bboothId\s*:/s.test(read(rel))).sort();
    expectMatchesAllowList(actual, allow.repoLikeBoothIdParam.files, "repoLikeBoothIdParam");
  });

  it("감사 기록은 lib/audit 로만 쓴다", () => {
    const files = [...walk(join(ROOT, "lib"), (n) => /\.tsx?$/.test(n)), ...walk(join(ROOT, "app"), (n) => /\.tsx?$/.test(n))]
      .filter((rel) => !rel.startsWith("lib/audit/"));
    const actual = files.filter((rel) => /insert\(auditLog\)|INSERT INTO audit_log/i.test(codeOnly(read(rel)))).sort();
    expectMatchesAllowList(actual, allow.auditInsertOutsideAudit.files, "auditInsertOutsideAudit");
  });

  it("저장소는 상태 머신·대기번호·도메인을 import 하지 않는다", () => {
    const repos = walk(join(ROOT, "lib/db/repo"), (n) => /\.ts$/.test(n));
    const actual = repos.filter((rel) => /from ["']@\/lib\/(order-status|queue|domain)/.test(read(rel))).sort();
    expectMatchesAllowList(actual, allow.repoImportsUpperLayer.files, "repoImportsUpperLayer");
  });

  it("서비스·system 관문 파일은 server-only 를 import 한다", () => {
    // 클라이언트 번들에 섞이면 Next 빌드가 실패하게 한다. 테스트는 vitest.config.ts alias 로 빈 모듈을 쓴다.
    const files = walk(join(ROOT, "lib"), (n) => n === "service.ts" || n === "system.ts");
    const actual = files.filter((rel) => !/^import ["']server-only["'];?$/m.test(read(rel))).sort();
    expectMatchesAllowList(actual, allow.serverOnlyMissing.files, "serverOnlyMissing");
  });

  it("scripts/ 는 허용된 소유자 연결 스크립트만 DB 에 직접 붙고, 서버 전용 모듈을 import 하지 않는다", () => {
    const scripts = walk(join(ROOT, "scripts"), (n) => /\.tsx?$/.test(n));
    const connects = scripts.filter((rel) => /\bpostgres\s*\(/.test(codeOnly(read(rel)))).sort();
    expectMatchesAllowList(connects, allow.scriptsOwnerConnection.files, "scriptsOwnerConnection");
    // tsx 로 실행되는 스크립트가 server-only 모듈을 부르면 import 순간 throw 한다
    const serverOnly = scripts.filter((rel) =>
      /from ["'](?:\.\.\/lib|@\/lib)\/(?:[\w-]+\/)*(?:service|system)["']|from ["'](?:\.\.\/lib|@\/lib)\/db\/tx["']/.test(read(rel)),
    );
    expect(serverOnly, `scripts/ 가 서버 전용 모듈을 import 합니다:\n  ${serverOnly.join("\n  ")}`).toEqual([]);
  });

  it("globals.css 밖의 CSS 에 새 색 값을 쓰지 않는다", () => {
    const css = [...walk(join(ROOT, "app"), (n) => n.endsWith(".css")), ...walk(join(ROOT, "components"), (n) => n.endsWith(".css"))]
      .filter((rel) => rel !== "app/globals.css");
    const actual: Record<string, number> = {};
    for (const rel of css) {
      const n = (read(rel).match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) ?? []).length;
      if (n > 0) actual[rel] = n;
    }
    expectCountsMatchAllowList(actual, allow.cssColorLiterals.files, "cssColorLiterals");
  });

  it("Tailwind 기본 팔레트 대신 토큰 색을 쓴다", () => {
    const tsx = [...walk(join(ROOT, "app"), (n) => n.endsWith(".tsx")), ...walk(join(ROOT, "components"), (n) => n.endsWith(".tsx"))];
    const palette = /\b(?:bg|text|border|ring|from|to|via|fill|stroke)-(?:red|amber|yellow|green|emerald|blue|slate|gray|zinc|neutral|stone|orange|lime|teal|cyan|sky|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;
    const actual: Record<string, number> = {};
    for (const rel of tsx) {
      const n = (read(rel).match(palette) ?? []).length;
      if (n > 0) actual[rel] = n;
    }
    expectCountsMatchAllowList(actual, allow.tailwindRawPalette.files, "tailwindRawPalette");
  });
});
