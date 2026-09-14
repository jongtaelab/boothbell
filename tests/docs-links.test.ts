/**
 * 문서의 상대 링크가 깨지지 않았는지 — git 인덱스 기준.
 *
 * ★ 파일 시스템이 아니라 인덱스(커밋될 내용)를 본다. 로컬에만 있는 미추적 폴더 때문에
 *   로컬은 통과하고 CI 는 실패하는 일을 막는다. 새 문서는 git add 한 뒤 검사된다.
 *
 * 대상: CLAUDE.md · README.md · claude/README.md · claude/<폴더>/README.md · claude/docs/** · claude/in-progress/**
 * 제외: claude/done/** (아카이브 불변 — 옮길 때 깨진 링크를 고치지 않는 규칙) · claude/docs/archive/** · 코드 블록 안
 */
import { execFileSync } from "node:child_process";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function inGitRepo(): boolean {
  try {
    git(["rev-parse", "--is-inside-work-tree"]);
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!inGitRepo())("문서 링크", () => {
  it("추적 중인 문서의 상대 링크는 추적 중인 파일·폴더를 가리킨다", () => {
    const tracked = new Set(git(["ls-files", "-z"]).split("\0").filter(Boolean));
    const dirs = new Set<string>();
    for (const file of tracked) {
      const parts = file.split("/");
      for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
    }

    const inScope = (f: string) =>
      f.endsWith(".md") && (
        f === "CLAUDE.md" || f === "README.md" || f === "claude/README.md"
        || /^claude\/[^/]+\/README\.md$/.test(f)
        || (f.startsWith("claude/docs/") && !f.startsWith("claude/docs/archive/"))
        || f.startsWith("claude/in-progress/")
      );

    const broken: string[] = [];
    for (const file of [...tracked].filter(inScope).sort()) {
      const text = git(["show", `:${file}`]).replace(/```[\s\S]*?```/g, "");
      for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
        const target = match[1]!;
        if (/^(https?:|mailto:|tel:|#)/.test(target)) continue;
        let path: string;
        try {
          path = decodeURIComponent(target.split("#")[0]!);
        } catch {
          broken.push(`${file} -> ${target} (주소 해석 실패)`);
          continue;
        }
        if (!path) continue;
        const full = posix.normalize(posix.join(posix.dirname(file), path)).replace(/\/$/, "");
        if (full === "." || full === "") continue;
        if (!tracked.has(full) && !dirs.has(full)) broken.push(`${file} -> ${target}`);
      }
    }
    expect(broken, `깨진 링크입니다 (새 문서라면 git add 후 다시 실행):\n  ${broken.join("\n  ")}`).toEqual([]);
  });
});
