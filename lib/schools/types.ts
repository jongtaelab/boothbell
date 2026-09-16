/**
 * 학교·소속 타입과 상수 — **목록(JSON)을 불러오지 않는다.**
 * 가입 화면 첫 번들이 이 파일만 가져가게 분리했다. 목록은 catalog.ts (브라우저는 동적 import).
 */

/** univ = 대학교·교육대학·산업대학·기술대학·각종학교(대학) · college = 전문대학·기능대학·각종학교(전문) */
export type SchoolKind = "univ" | "college";

/** [코드, 학교명, 구분, 캠퍼스(본교는 ""), 지역("서울 마포구"), 닫힘(1 = 폐교·목록에서 빠짐)] */
export type SchoolRow = [code: string, name: string, kind: SchoolKind, campus: string, region: string, closed: 0 | 1];

export type SchoolSnapshot = {
  source: string;
  surveyYear: number;
  generatedAt: string;
  schools: SchoolRow[];
};

export type School = {
  code: string;
  name: string;
  kind: SchoolKind;
  campus: string;
  region: string;
  closed: boolean;
};

export const SCHOOL_KIND_LABEL: Record<SchoolKind, string> = { univ: "대학", college: "전문대" };

export const EVENT_KINDS = ["school", "other"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** 입력 길이 상한 — 화면 maxLength · zod · DB CHECK(0018) 가 같은 값을 쓴다 */
export const AFFILIATION_LIMITS = { schoolName: 60, department: 40, eventName: 40 } as const;
