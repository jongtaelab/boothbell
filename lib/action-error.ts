import { DomainError } from "@/lib/db/context";

/**
 * Server Action 응답 관례 — 모든 Action 은 ActionResult 하나로 답한다.
 *
 *   성공 { ok: true, ...데이터 }            ← ok(data)
 *   실패 { ok: false, error, code?, field?, ...플래그 }  ← fail(문구, 추가 필드)
 *
 * - error 는 화면에 그대로 띄우는 한글 문구다. 예외에서 문구를 꺼낼 때는 반드시 actionError() 를 거친다.
 * - code 는 화면이 분기할 때 쓰는 안정된 값, field 는 문제가 된 입력 이름이다.
 * - useActionState 로 쓰는 폼 Action 은 이전 상태를 `ActionResult | null` 로 받고 초기값은 null 이다.
 * - Server Action 파일(use server 지시어)은 async 함수만 내보낼 수 있으므로
 *   ok()/fail() 헬퍼는 여기 두고 Action 파일에서는 가져다 쓰기만 한다.
 */
export type ActionSuccess<T extends object = object> = { ok: true } & T;
export type ActionFailure<F extends object = object> = { ok: false; error: string; code?: string; field?: string } & F;
export type ActionResult<T extends object = object, F extends object = object> = ActionSuccess<T> | ActionFailure<F>;

export function ok(): ActionSuccess;
export function ok<T extends object>(data: T): ActionSuccess<T>;
export function ok<T extends object>(data?: T): ActionSuccess<T> {
  return { ...(data as T), ok: true };
}

export function fail(error: string): ActionFailure;
export function fail<F extends object>(error: string, extra: F): ActionFailure<F>;
export function fail<F extends object>(error: string, extra?: F): ActionFailure<F> {
  return { ...(extra as F), ok: false, error };
}

/**
 * Server Action 응답에 SQL/드라이버 오류를 노출하지 않고 의도된 도메인 오류만 전달한다.
 * DomainError 계열(ConflictError·ForbiddenError·PolicyError 포함)만 문구를 통과시키고
 * 나머지는 fallback 으로 바꾼다 — 원래 오류의 message 는 어떤 경우에도 응답에 싣지 않는다.
 */
export function actionError(error: unknown, fallback: string): string {
  return error instanceof DomainError ? error.message : fallback;
}
