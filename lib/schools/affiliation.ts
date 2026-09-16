/**
 * 부스 소속 — 가입할 때 한 번 정하고 바꾸지 않는다 (결정 D4 · drizzle/0018 트리거).
 *
 * 입력 모양 검증은 zod(affiliationFields), 학교 코드 대조는 resolveAffiliation 이 한다.
 * ★ 목록에서 고른 학교는 **클라이언트가 보낸 이름을 믿지 않고** 코드로 목록에서 이름·구분을 채운다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_가입_학교_선택!/02_설계.md §5.5
 */
import { z } from "zod";
import { findSchool } from "./catalog";
import { AFFILIATION_LIMITS, EVENT_KINDS, type EventKind, type SchoolKind } from "./types";

export { AFFILIATION_LIMITS, EVENT_KINDS, type EventKind } from "./types";

const MSG = {
  eventKind: "어디서 여는 부스인지 골라 주세요.",
  school: "학교를 검색해서 고르거나 직접 입력해 주세요.",
  unknownSchool: "목록에 없는 학교예요. 다시 검색해 주세요.",
} as const;

/** 앞뒤 공백 제거 · 연속 공백 한 칸 */
const tidy = (max: number, message: string) =>
  z.string().optional().default("")
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, message));

export const affiliationFields = {
  eventKind: z.enum(EVENT_KINDS, { errorMap: () => ({ message: MSG.eventKind }) }),
  schoolCode: z.string().optional().default("").transform((v) => v.trim()).pipe(z.string().max(16, MSG.unknownSchool)),
  schoolName: tidy(AFFILIATION_LIMITS.schoolName, `학교 이름은 ${AFFILIATION_LIMITS.schoolName}자 이하여야 합니다.`),
  department: tidy(AFFILIATION_LIMITS.department, `학과·동아리는 ${AFFILIATION_LIMITS.department}자 이하여야 합니다.`),
  eventName: tidy(AFFILIATION_LIMITS.eventName, `행사 이름은 ${AFFILIATION_LIMITS.eventName}자 이하여야 합니다.`),
};

export type AffiliationInput = {
  eventKind: EventKind;
  schoolCode: string;
  schoolName: string;
  department: string;
  eventName: string;
};

/** booth 테이블에 그대로 들어가는 값 */
export type Affiliation = {
  eventKind: EventKind;
  schoolCode: string | null;
  schoolName: string | null;
  schoolKind: SchoolKind | null;
  department: string | null;
  eventName: string | null;
};

export type AffiliationField = "eventKind" | "schoolCode" | "schoolName" | "department" | "eventName";

export type AffiliationResult =
  | { ok: true; value: Affiliation }
  | { ok: false; error: string; field: AffiliationField };

export function resolveAffiliation(input: AffiliationInput): AffiliationResult {
  if (input.eventKind === "other") {
    return {
      ok: true,
      value: { eventKind: "other", schoolCode: null, schoolName: null, schoolKind: null, department: null, eventName: input.eventName || null },
    };
  }
  const department = input.department || null;
  if (input.schoolCode) {
    const school = findSchool(input.schoolCode);
    if (!school || school.closed) return { ok: false, error: MSG.unknownSchool, field: "schoolCode" };
    return {
      ok: true,
      value: { eventKind: "school", schoolCode: school.code, schoolName: school.name, schoolKind: school.kind, department, eventName: null },
    };
  }
  if (!input.schoolName) return { ok: false, error: MSG.school, field: "schoolName" };
  // 직접 입력 — 친 그대로 저장한다. 관리자가 /admin/schools 에서 보고 목록에 추가한다 (결정 D2)
  return {
    ok: true,
    value: { eventKind: "school", schoolCode: null, schoolName: input.schoolName, schoolKind: null, department, eventName: null },
  };
}
