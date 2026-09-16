/**
 * 가입 학교 선택 — 목록 스냅숏 · 검색 · 소속 입력 검증 (DB 없음).
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_가입_학교_선택!/02_설계.md §4 · §5
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { signUpInput } from "@/lib/auth/validate";
import { SCHOOL_ALIASES } from "@/lib/schools/aliases";
import { resolveAffiliation, type AffiliationInput } from "@/lib/schools/affiliation";
import { findSchool, SCHOOLS } from "@/lib/schools/catalog";
import { normalizeSchoolName, searchSchools } from "@/lib/schools/search";
import type { School } from "@/lib/schools/types";

const names = (list: School[]) => list.map((s) => s.name);
const top = (q: string) => searchSchools(SCHOOLS, q)[0];

describe("학교 목록 스냅숏", () => {
  it("코드는 겹치지 않고 모양이 맞다 (U = 대학알리미 7자리 · M = 수동) — DB CHECK 와 같은 규칙", () => {
    const codes = SCHOOLS.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const s of SCHOOLS) {
      expect(s.code).toMatch(/^[UM]\d{7}$/);
      expect(["univ", "college"]).toContain(s.kind);
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.name.length).toBeLessThanOrEqual(60);
    }
  });

  it("대학·전문대만 — 고등학교·대학원·사이버대학·방송통신대학은 없다 (결정 8 · Q5)", () => {
    expect(SCHOOLS.filter((s) => !s.closed).length).toBeGreaterThanOrEqual(400);
    for (const s of SCHOOLS) {
      expect(s.name).not.toMatch(/고등학교$|대학원|사이버|방송통신/);
    }
  });

  it("축제가 큰 학교·예외 분류 학교가 빠지지 않았다", () => {
    for (const name of ["서울대학교", "고려대학교", "고려대학교(세종)", "연세대학교", "한양대학교(ERICA)",
      "한국과학기술원", "한국예술종합학교", "인하공업전문대학", "명지전문대학", "경인교육대학교"]) {
      expect(SCHOOLS.some((s) => s.name === name), name).toBe(true);
    }
  });

  it("같은 이름 캠퍼스는 캠퍼스·지역으로 구분된다 (제2캠퍼스는 이름이 같다)", () => {
    const hongik = SCHOOLS.filter((s) => s.name === "홍익대학교");
    expect(hongik.length).toBe(2);
    expect(new Set(hongik.map((s) => `${s.region}|${s.campus}`)).size).toBe(2);
  });

  it("한 학교 한 줄로 저장된다 — 매년 갱신 PR 에서 바뀐 학교만 보이게", () => {
    const raw = readFileSync(join(process.cwd(), "lib/schools/schools.json"), "utf8");
    const rowLines = raw.split("\n").filter((l) => l.trim().startsWith('["'));
    expect(rowLines.length).toBe(SCHOOLS.length);
  });

  it("약칭이 가리키는 코드는 전부 목록에 있다", () => {
    for (const [alias, codes] of Object.entries(SCHOOL_ALIASES)) {
      expect(codes.length, alias).toBeGreaterThan(0);
      for (const code of codes) expect(findSchool(code), `${alias} → ${code}`).toBeDefined();
    }
  });
});

describe("학교 검색", () => {
  it("줄여 써도 찾는다 — 서울대 · 고려대 · 인하공업전문대", () => {
    expect(top("서울대")?.name).toBe("서울대학교");
    expect(top("고려대")?.name).toBe("고려대학교");
    expect(top("인하공업전문대")?.name).toBe("인하공업전문대학");
  });

  it("본교가 캠퍼스보다 먼저 · 캠퍼스도 같이 나온다", () => {
    const r = names(searchSchools(SCHOOLS, "고려대"));
    expect(r[0]).toBe("고려대학교");
    expect(r).toContain("고려대학교(세종)");
    const hongik = searchSchools(SCHOOLS, "홍익대");
    expect(hongik[0]?.campus).toBe("");
    expect(hongik.some((s) => s.campus === "제2캠퍼스")).toBe(true);
  });

  it("약칭 — 카이스트 · 한예종 · 홍대 · 외대 · 인하공전", () => {
    expect(top("카이스트")?.name).toBe("한국과학기술원");
    expect(top("KAIST")?.name).toBe("한국과학기술원");
    expect(top("한예종")?.name).toBe("한국예술종합학교");
    expect(top("홍대")?.name).toBe("홍익대학교");
    expect(top("외대")?.name).toBe("한국외국어대학교");
    expect(top("인하공전")?.name).toBe("인하공업전문대학");
  });

  it("공백·괄호는 무시한다", () => {
    expect(top(" 고려 대학교 ( 세종 ) ")?.name).toBe("고려대학교(세종)");
    expect(normalizeSchoolName("고려대학교 (세종)")).toBe(normalizeSchoolName("고려대학교(세종)"));
  });

  it("빈 검색어는 결과 없음 · 결과는 20건까지 · 없는 이름은 0건", () => {
    expect(searchSchools(SCHOOLS, "   ")).toEqual([]);
    expect(searchSchools(SCHOOLS, "대").length).toBe(20);
    expect(searchSchools(SCHOOLS, "호그와트마법학교")).toEqual([]);
  });

  it("닫힌 학교는 검색되지 않는다", () => {
    const open = SCHOOLS.find((s) => s.name === "서울대학교")!;
    const closed: School = { ...open, code: "M9999999", closed: true };
    const r = searchSchools([closed], "서울대");
    expect(r).toEqual([]);
  });
});

describe("소속 입력 — 가입 검증", () => {
  const base = { email: "a@b.co", password: "0123456789", boothName: "컴공 떡볶이" };
  const snu = SCHOOLS.find((s) => s.name === "서울대학교")!;
  const parse = (extra: Record<string, unknown>) => signUpInput.safeParse({ ...base, ...extra });
  const resolve = (extra: Partial<AffiliationInput>) => {
    const { eventKind, schoolCode, schoolName, department, eventName } = signUpInput.parse({ ...base, ...extra });
    return resolveAffiliation({ eventKind, schoolCode, schoolName, department, eventName });
  };

  it("어디서 여는 부스인지는 필수다", () => {
    const r = parse({});
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0]?.path[0]).toBe("eventKind");
    expect(parse({ eventKind: "festival" }).success).toBe(false);
  });

  it("목록 학교 — 클라이언트가 보낸 이름은 버리고 코드로 이름·구분을 채운다", () => {
    const r = resolve({ eventKind: "school", schoolCode: snu.code, schoolName: "가짜대학교", department: "  컴퓨터   공학부 " });
    expect(r).toEqual({ ok: true, value: {
      eventKind: "school", schoolCode: snu.code, schoolName: "서울대학교", schoolKind: "univ", department: "컴퓨터 공학부", eventName: null,
    } });
  });

  it("목록에 없는 코드는 거부한다 (조작된 폼)", () => {
    const r = resolve({ eventKind: "school", schoolCode: "U0000000" });
    expect(r).toMatchObject({ ok: false, field: "schoolCode" });
    expect(parse({ eventKind: "school", schoolCode: "x".repeat(17) }).success).toBe(false);
  });

  it("학교 축제인데 학교가 없으면 거부 · 직접 입력은 친 그대로 저장 (공백만 정리)", () => {
    expect(resolve({ eventKind: "school" })).toMatchObject({ ok: false, field: "schoolName" });
    expect(resolve({ eventKind: "school", schoolName: "   " })).toMatchObject({ ok: false, field: "schoolName" });
    expect(resolve({ eventKind: "school", schoolName: "  부스벨  대학교 " })).toEqual({ ok: true, value: {
      eventKind: "school", schoolCode: null, schoolName: "부스벨 대학교", schoolKind: null, department: null, eventName: null,
    } });
  });

  it("그 밖의 행사 — 학교 값이 와도 버리고 행사 이름만 (선택)", () => {
    expect(resolve({ eventKind: "other", schoolCode: snu.code, schoolName: "x", department: "y", eventName: " 망원 플리마켓 " })).toEqual({
      ok: true, value: { eventKind: "other", schoolCode: null, schoolName: null, schoolKind: null, department: null, eventName: "망원 플리마켓" },
    });
    expect(resolve({ eventKind: "other" })).toMatchObject({ ok: true, value: { eventName: null } });
  });

  it("길이 상한 — 학교 60 · 학과 40 · 행사 40 (DB CHECK 와 같다)", () => {
    expect(parse({ eventKind: "school", schoolName: "가".repeat(60) }).success).toBe(true);
    expect(parse({ eventKind: "school", schoolName: "가".repeat(61) }).success).toBe(false);
    expect(parse({ eventKind: "school", schoolCode: snu.code, department: "가".repeat(41) }).success).toBe(false);
    expect(parse({ eventKind: "other", eventName: "가".repeat(41) }).success).toBe(false);
  });

  it("첫 오류는 화면 위쪽 칸을 가리킨다 — 소속 → 부스 이름 → 이메일 → 비밀번호", () => {
    const r = signUpInput.safeParse({ email: "x", password: "1", boothName: "" });
    expect(!r.success && r.error.issues.map((i) => i.path[0])).toEqual(["eventKind", "boothName", "email", "password"]);
  });
});
