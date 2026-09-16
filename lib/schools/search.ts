/**
 * 학교 검색 — 순수 함수. 브라우저(가입 화면)와 테스트가 같이 쓴다.
 *
 * 규칙 (02_설계.md §4.1)
 *   · 공백·괄호·가운뎃점 무시, 영문 소문자
 *   · "대학교" ↔ "대", "전문대학" ↔ "전문대" — `서울대` 로 서울대학교를 찾는다
 *   · 약칭은 aliases.ts
 *   · 이름이 검색어로 시작 > 포함 · 같으면 본교 > 캠퍼스 · 대학 > 전문대 · 가나다
 *   · 닫힌(폐교) 학교는 검색되지 않는다
 */
import { SCHOOL_ALIASES } from "./aliases";
import type { School } from "./types";

export const SEARCH_LIMIT = 20;

/** 비교용 이름. 관리자 화면에서 직접 입력한 이름을 묶을 때도 쓴다 */
export function normalizeSchoolName(value: string): string {
  return value.normalize("NFC").toLowerCase().replace(/[\s()（）[\]·.,\-_]/g, "");
}

/** 긴 꼬리부터 줄인다 — "전문대학" 이 "대학" 보다 먼저 */
function shorten(name: string): string {
  return name.replace(/전문대학$/, "전문대").replace(/대학교$/, "대").replace(/대학$/, "대");
}

/** 한 학교를 찾을 수 있는 이름들 (정식 이름 · 줄인 이름 · 괄호 앞 본이름) */
function keysOf(school: School): string[] {
  const full = normalizeSchoolName(school.name);
  const base = normalizeSchoolName(school.name.replace(/\(.*\)$/, ""));
  return [...new Set([full, shorten(full), base, shorten(base)])];
}

type Scored = { school: School; score: number };

export function searchSchools(schools: readonly School[], query: string, limit = SEARCH_LIMIT): School[] {
  const q = normalizeSchoolName(query);
  if (!q) return [];
  const qShort = shorten(q);
  const aliasCodes = new Set(
    Object.entries(SCHOOL_ALIASES).filter(([alias]) => normalizeSchoolName(alias) === q).flatMap(([, codes]) => codes),
  );

  const scored: Scored[] = [];
  for (const school of schools) {
    if (school.closed) continue;
    let score = -1;
    if (aliasCodes.has(school.code)) score = 0;
    else {
      const keys = keysOf(school);
      if (keys.some((k) => k === q || k === qShort)) score = 1;
      else if (keys.some((k) => k.startsWith(q) || k.startsWith(qShort))) score = 2;
      else if (keys.some((k) => k.includes(q) || k.includes(qShort))) score = 3;
    }
    if (score >= 0) scored.push({ school, score });
  }

  return scored
    .sort((a, b) =>
      a.score - b.score
      || Number(Boolean(a.school.campus)) - Number(Boolean(b.school.campus))
      || (a.school.kind === b.school.kind ? 0 : a.school.kind === "univ" ? -1 : 1)
      || a.school.name.localeCompare(b.school.name, "ko"))
    .slice(0, limit)
    .map((s) => s.school);
}
