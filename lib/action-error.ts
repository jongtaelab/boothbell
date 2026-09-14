import { ConflictError, DomainError, ForbiddenError } from "@/lib/db/context";
import { PolicyError } from "@/lib/policy";

/** Server Action 응답에 SQL/드라이버 오류를 노출하지 않고 의도된 도메인 오류만 전달한다. */
export function actionError(error: unknown, fallback: string): string {
  return error instanceof ConflictError || error instanceof ForbiddenError || error instanceof PolicyError || error instanceof DomainError
    ? error.message
    : fallback;
}
