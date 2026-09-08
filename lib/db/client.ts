/**
 * DB 커넥션.
 *
 * Supabase Supavisor(transaction mode)를 쓴다. 세션이 요청마다 다른 커넥션에
 * 붙을 수 있으므로 `SET`(세션 단위)은 절대 쓰지 않는다. 반드시 트랜잭션 안에서
 * `SET LOCAL`을 쓴다. → lib/db/tx.ts
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { schema } from "./schema";

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    "DATABASE_URL 이 없습니다. .env.local 을 만들고 Supabase 커넥션 문자열을 넣어 주세요. (.env.example 참고)",
  );
}

// Supavisor transaction mode 에서는 prepared statement 를 쓸 수 없다.
const client = postgres(url, {
  prepare: false,
  max: Number(process.env.DB_POOL_MAX ?? 10),
  idle_timeout: 20,
  connect_timeout: 10,
});

export const db = drizzle(client, { schema });
export const sqlClient = client;
export type Db = typeof db;
