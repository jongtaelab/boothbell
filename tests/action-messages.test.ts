/**
 * 오류 모델 · Server Action 응답 관례. DB 없이 돈다.
 *
 * - 저장소·도메인이 한글 문구를 일반 Error 로 던지면 actionError() 가 대체 문구로 바꿔 화면에서 사라진다 (진단 B-3).
 *   사용자에게 닿아야 할 문구는 DomainError 로 던진다.
 * - Action 은 ActionResult 하나로 답하고, 예외 문구는 actionError() 를 거친다 (진단 C-4).
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-14_전체_구조_검토/01_진단.md
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { actionError, fail, ok, type ActionResult } from "@/lib/action-error";
import { ConflictError, DomainError, ForbiddenError } from "@/lib/db/context";
import { PolicyError } from "@/lib/policy";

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

/** 한글 문구를 일반 Error 로 던지는 줄. 문자열·템플릿 리터럴 모두 */
const KOREAN_PLAIN_ERROR = /throw new Error\(\s*["'`][^"'`]*[가-힣]/;

/**
 * 사용자 문구가 DomainError 여야 하는 파일.
 * 설정·암호문·감사 입력 검사(lib/mail · lib/crypto · lib/admin/token · lib/audit/events)는
 * 화면에 내면 설정 이름이 새는 내부 오류라 일반 Error 로 둔다 — 여기 넣지 않는다.
 */
const DOMAIN_FILES = [
  ...walk(join(ROOT, "lib/db/repo"), (n) => n.endsWith(".ts")),
  ...walk(join(ROOT, "lib/domain"), (n) => n.endsWith(".ts")),
  "lib/order-status.ts",
  "lib/queue.ts",
  "lib/db/tx.ts",
  "lib/auth/sign-up.ts",
  "lib/team/service.ts",
  "lib/admin/commands.ts",
];

const ACTION_FILES = walk(join(ROOT, "app"), (n) => /^actions\.tsx?$/.test(n))
  .concat(walk(join(ROOT, "app"), (n) => n.endsWith(".ts")).filter((rel) => rel.includes("/_actions/")))
  .filter((rel) => /^["']use server["']/m.test(read(rel)))
  .sort();

describe("오류 문구 규칙", () => {
  it("검사식이 한글 일반 Error 를 잡고 DomainError·영문 내부 오류는 통과시킨다", () => {
    expect(KOREAN_PLAIN_ERROR.test(`throw new Error("받은 금액을 입력해 주세요.");`)).toBe(true);
    expect(KOREAN_PLAIN_ERROR.test("throw new Error(`민감 필드: ${key}`);")).toBe(true);
    expect(KOREAN_PLAIN_ERROR.test(`throw new DomainError("받은 금액을 입력해 주세요.");`)).toBe(false);
    expect(KOREAN_PLAIN_ERROR.test(`throw new Error("unexpected");`)).toBe(false);
  });

  it("저장소·도메인은 한글 문구를 일반 Error 로 던지지 않는다 (DomainError 로)", () => {
    expect(DOMAIN_FILES.length).toBeGreaterThan(10);
    const offenders = DOMAIN_FILES.flatMap((rel) =>
      codeOnly(read(rel)).split("\n")
        .filter((line) => KOREAN_PLAIN_ERROR.test(line))
        .map((line) => `${rel}: ${line.trim()}`),
    );
    expect(offenders, `DomainError 로 바꾸세요:\n  ${offenders.join("\n  ")}`).toEqual([]);
  });

  it("Server Action 파일은 ActionResult 관례를 따르고 예외 문구를 직접 싣지 않는다", () => {
    expect(ACTION_FILES.length).toBeGreaterThanOrEqual(16);
    const problems: string[] = [];
    for (const rel of ACTION_FILES) {
      const src = codeOnly(read(rel));
      const returnsValue = /export async function \w+\([^)]*\)\s*:\s*Promise<(?!void>)/.test(src);
      if (returnsValue && !/from ["']@\/lib\/action-error["']/.test(src)) problems.push(`${rel}: ActionResult 를 쓰지 않습니다`);
      if (/ZodError/.test(src)) problems.push(`${rel}: ZodError 를 직접 다룹니다 — safeParse 로`);
      // 서버 로그(console.error)는 제외 — 응답으로 나가는 줄(return · fail() · ok())만 본다
      if (/(?:\breturn\b|\bfail\(|\bok\()[^\n]*\b(?:error|err|e)\.message\b/.test(src)) problems.push(`${rel}: 예외 message 를 응답에 싣습니다 — actionError() 로`);
      if (/\.parse\(/.test(src)) problems.push(`${rel}: .parse() 는 예외를 던집니다 — safeParse 로`);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
});

describe("오류 모델", () => {
  it("DomainError 는 안정된 code 와 status 를 갖는다", () => {
    const plain = new DomainError("주문 금액보다 적어요.");
    expect([plain.code, plain.status, plain.name]).toEqual(["DOMAIN_RULE", 400, "DomainError"]);
    const custom = new DomainError("부스를 찾을 수 없습니다.", { code: "BOOTH_NOT_FOUND", status: 404 });
    expect([custom.code, custom.status]).toEqual(["BOOTH_NOT_FOUND", 404]);
  });

  it("ConflictError · ForbiddenError · PolicyError 는 DomainError 다", () => {
    const conflict = new ConflictError();
    expect(conflict).toBeInstanceOf(DomainError);
    expect([conflict.code, conflict.status, conflict.name]).toEqual(["CONFLICT", 409, "ConflictError"]);
    const forbidden = new ForbiddenError();
    expect(forbidden).toBeInstanceOf(DomainError);
    expect([forbidden.code, forbidden.status]).toEqual(["FORBIDDEN", 403]);
    const unauthenticated = new PolicyError("UNAUTHENTICATED", "로그인이 필요합니다.");
    expect(unauthenticated).toBeInstanceOf(DomainError);
    expect([unauthenticated.code, unauthenticated.status, unauthenticated.name]).toEqual(["UNAUTHENTICATED", 401, "PolicyError"]);
    expect(new PolicyError("READ_ONLY", "읽기만 가능합니다.").status).toBe(403);
  });
});

describe("actionError", () => {
  it("DomainError 계열 문구만 통과시킨다", () => {
    expect(actionError(new DomainError("받은 금액을 입력해 주세요."), "대체")).toBe("받은 금액을 입력해 주세요.");
    expect(actionError(new ConflictError("다른 기기에서 이미 처리했습니다."), "대체")).toBe("다른 기기에서 이미 처리했습니다.");
    expect(actionError(new ForbiddenError(), "대체")).toBe("접근 권한이 없습니다.");
    expect(actionError(new PolicyError("READ_ONLY", "이용 기간이 끝나 읽기만 가능합니다."), "대체")).toBe("이용 기간이 끝나 읽기만 가능합니다.");
  });

  it("그 밖의 오류는 원래 문구를 절대 싣지 않는다 (DB 오류·이메일·전화번호)", () => {
    const leaks = [
      new Error('duplicate key value violates unique constraint "account_email_uq" Key (email)=(owner@example.com)'),
      new Error("phone 01012345678 decrypt failed"),
      new RangeError("금액은 원 단위 정수여야 합니다."),
      new TypeError("fetch failed"),
      Object.assign(new Error("relation \"order\" does not exist"), { code: "42P01" }),
      "문자열 예외",
      { message: "객체 예외" },
      null,
      undefined,
    ];
    for (const leak of leaks) expect(actionError(leak, "처리하지 못했습니다")).toBe("처리하지 못했습니다");
  });
});

describe("ActionResult", () => {
  it("ok() 는 { ok: true, ...데이터 } 를 만든다", () => {
    expect(ok()).toEqual({ ok: true });
    const created: ActionResult<{ orderId: string }> = ok({ orderId: "o-1" });
    expect(created).toEqual({ ok: true, orderId: "o-1" });
  });

  it("fail() 은 { ok: false, error, ...추가 필드 } 를 만들고 추가 필드가 ok·error 를 덮지 못한다", () => {
    expect(fail("기기를 다시 연결해 주세요")).toEqual({ ok: false, error: "기기를 다시 연결해 주세요" });
    expect(fail("이메일을 확인해 주세요", { field: "email", email: "a@b.c" })).toEqual({ ok: false, error: "이메일을 확인해 주세요", field: "email", email: "a@b.c" });
    const forged = fail("진짜 문구", { ok: true, error: "가짜 문구" } as unknown as { uncertain: boolean });
    expect(forged.ok).toBe(false);
    expect(forged.error).toBe("진짜 문구");
  });

  it("ok 로 좁히면 성공 데이터와 실패 플래그를 타입으로 구분한다", () => {
    const result = fail("주문 결과를 확인하지 못했어요", { uncertain: true }) as ActionResult<{ orderId: string }, { uncertain?: boolean; reauth?: boolean }>;
    if (result.ok) throw new Error("실패여야 합니다");
    expect(result.uncertain).toBe(true);
    expect(result.reauth).toBeUndefined();
  });
});
