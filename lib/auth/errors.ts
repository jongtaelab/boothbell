/**
 * DB 에러 판별. drizzle 0.45 는 드라이버 에러를 DrizzleQueryError 로 한 번 감싼다.
 */
type PgError = { code?: string; constraint_name?: string; constraint?: string; cause?: unknown };

export function isUniqueViolation(e: unknown, constraint: string): boolean {
  for (let cur = e as PgError | undefined, depth = 0; cur && depth < 3; cur = cur.cause as PgError, depth++) {
    if (cur.code === "23505" && (cur.constraint_name ?? cur.constraint) === constraint) return true;
  }
  return false;
}
