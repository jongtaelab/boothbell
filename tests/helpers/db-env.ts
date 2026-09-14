/**
 * vitest setupFile — 모든 테스트 파일보다 먼저 한 번 돈다.
 *
 * 허용된 테스트 DB 가 아니면 DATABASE_URL · DIRECT_URL 을 빈 문자열로 만든다.
 * ★ delete 하지 않는다. 각 테스트 파일의 loadEnvLocal() 은 undefined 인 키만 채우므로
 *   빈 문자열이면 .env.local 값이 다시 들어오지 않는다.
 * lib/db/client.ts 는 커넥션을 처음 쓸 때 만들기 때문에 import 순서와 무관하게 적용된다.
 */
import { decideTestDatabase } from "./db-guard";
import { loadEnvLocal } from "./env";

loadEnvLocal();
const decision = decideTestDatabase(process.env);
if (decision.allowed) {
  process.env.TEST_DB_GUARD = "ok";
} else {
  if (process.env.DATABASE_URL) process.env.DATABASE_URL = "";
  if (process.env.DIRECT_URL) process.env.DIRECT_URL = "";
  process.env.TEST_DB_GUARD = "blocked";
  process.env.TEST_DB_GUARD_REASON = decision.reason;
}
