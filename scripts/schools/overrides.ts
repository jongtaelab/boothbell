/**
 * 학교 목록 수동 보정 — `npm run schools:build` 가 읽는다.
 *
 * 슈퍼어드민 「목록에 없는 학교」(/admin/schools)에서 확인한 뒤 여기에 추가하고 다시 빌드한다.
 *   · 대학알리미에 있는데 종류 범위(사이버대학 등)에서 빠진 학교 → INCLUDE_CODES
 *   · 대학알리미에 아예 없는 학교 → MANUAL_SCHOOLS (코드 M + 7자리 · 한 번 쓴 번호는 다시 쓰지 않는다)
 * 약칭으로 못 찾은 경우는 여기가 아니라 lib/schools/aliases.ts 다.
 */
import type { SchoolKind, SchoolRow } from "../../lib/schools/types";

/** 대학알리미 schlId(7자리) → 넣을 구분 */
export const INCLUDE_CODES: Record<string, SchoolKind> = {};

/** [코드, 학교명, 구분, 캠퍼스, 지역, 0] */
export const MANUAL_SCHOOLS: SchoolRow[] = [];
