import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    // 실 DB 테스트 대상 판정 — 허용된 테스트 DB 가 아니면 DB 주소를 비운다
    setupFiles: ["./tests/helpers/db-env.ts"],
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "."),
      // 실제 패키지는 react-server 조건 밖에서 throw 한다 → tests/helpers/server-only.ts
      "server-only": resolve(__dirname, "tests/helpers/server-only.ts"),
    },
  },
});
