import type { Config } from "drizzle-kit";

export default {
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
  // 마이그레이션은 항상 확인 후 적용한다. 축제 당일에 자동 적용하지 않는다.
  strict: true,
  verbose: true,
} satisfies Config;
