import type { Config } from "drizzle-kit";

export default {
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // 마이그레이션(DDL)은 직접 연결(DIRECT_URL, 5432)로 나간다.
  // DATABASE_URL 은 Supavisor transaction mode(6543) 라서 세션이 유지되지 않는다.
  // scripts/db-setup.ts 와 같은 폴백 규칙을 쓴다. → docs/08-architecture.md §13.1
  dbCredentials: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "" },
  // 마이그레이션은 항상 확인 후 적용한다. 축제 당일에 자동 적용하지 않는다.
  strict: true,
  verbose: true,
} satisfies Config;
