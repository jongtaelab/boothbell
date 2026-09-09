/**
 * DB 커넥션.
 *
 * Supabase Supavisor(transaction mode)를 쓴다. 세션이 요청마다 다른 커넥션에
 * 붙을 수 있으므로 `SET`(세션 단위)은 절대 쓰지 않는다. 반드시 트랜잭션 안에서
 * `SET LOCAL`을 쓴다. → lib/db/tx.ts
 *
 * ★ 커넥션은 **처음 쓸 때** 만든다.
 * 모듈을 읽는 순간 만들면 `next build` 가 라우트를 평가할 때도 DATABASE_URL 을
 * 요구하게 되고, **빌드가 런타임 시크릿에 묶인다.**
 * (2026.09.09 — API 라우트를 추가하자 Vercel Preview 빌드가 실제로 깨졌다)
 *
 * ★ 접속 역할은 `boothbell_app` 이어야 한다. `postgres` 는 BYPASSRLS 라
 *   정책이 있어도 전부 우회한다. → docs/08-architecture.md §13.1.1
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { schema } from "./schema";

let cachedClient: ReturnType<typeof postgres> | null = null;
let cachedDb: ReturnType<typeof build> | null = null;

function build(client: ReturnType<typeof postgres>) {
  return drizzle(client, { schema });
}

/** postgres.js 클라이언트. 테스트에서 커넥션을 닫을 때만 직접 쓴다. */
export function getSqlClient() {
  if (cachedClient) return cachedClient;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL 이 없습니다. .env.local 을 만들고 Supabase 커넥션 문자열을 넣어 주세요. (.env.example 참고)",
    );
  }
  // Supavisor transaction mode 에서는 prepared statement 를 쓸 수 없다.
  //
  // ★ `?? 10` 을 쓰지 않는다. `??` 는 undefined/null 만 잡는다.
  //   환경변수가 **빈 문자열**이면 그대로 통과해 Number("") === 0 이 되고,
  //   max: 0 이면 커넥션을 하나도 못 연다. 연결 시도조차 안 하고 실패한다.
  //   (2026.09.09 — Vercel 에 DB_POOL_MAX 가 빈 값으로 저장돼 있어 배포에서만 터졌다)
  //   `|| 10` 은 0·NaN·"" 을 전부 기본값으로 돌린다.
  cachedClient = postgres(url, {
    prepare: false,
    max: Number(process.env.DB_POOL_MAX) || 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return cachedClient;
}

/**
 * drizzle 인스턴스.
 * ★ 이걸 직접 쓰지 않는다. withBooth() / withSystem() 을 지난다.
 *   tests/no-raw-db.test.ts 가 막는다.
 */
export function getDb() {
  return (cachedDb ??= build(getSqlClient()));
}

export type Db = ReturnType<typeof getDb>;
