/**
 * 가입할 때 고르는 학교 목록 — 대학알리미 스냅숏 (scripts/schools/build.ts 가 만든다).
 *
 * 서버(가입 검증)와 브라우저(검색)가 **같은 파일**을 본다.
 * 브라우저는 「학교 축제」를 누를 때 이 모듈을 동적으로 불러온다 — 가입 화면 첫 번들에 넣지 않는다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_가입_학교_선택!/02_설계.md §5.1
 */
import snapshot from "./schools.json";
import type { School, SchoolSnapshot } from "./types";

export type { School, SchoolKind, SchoolRow, SchoolSnapshot } from "./types";

const data = snapshot as SchoolSnapshot;

export const SCHOOL_SNAPSHOT_INFO = { source: data.source, surveyYear: data.surveyYear, generatedAt: data.generatedAt };

/** 닫힌 학교까지 전부 (검증·표시용). 검색은 search.ts 가 닫힌 학교를 뺀다 */
export const SCHOOLS: readonly School[] = data.schools.map(([code, name, kind, campus, region, closed]) => ({
  code, name, kind, campus, region, closed: closed === 1,
}));

const byCode = new Map(SCHOOLS.map((s) => [s.code, s]));

export function findSchool(code: string): School | undefined {
  return byCode.get(code);
}
