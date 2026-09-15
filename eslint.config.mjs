/**
 * ESLint (flat config) — Next.js 16 은 `next lint` 가 없다. `npm run lint` 로 직접 돈다.
 * → node_modules/next/dist/docs/01-app/03-api-reference/05-config/03-eslint.md
 *
 * ★ 2026-09-15 첫 도입 (운영 검증 폴더 S2-1 · 구조 검토 W7)
 *   기존 코드에서 이미 걸리는 규칙은 경고로 시작한다(아래 STARTED_AS_WARN). 오류 0 이 CI 조건이고,
 *   경고는 고칠 때마다 줄인다. 새 규칙을 경고로 내리는 것은 이유를 적을 때만 한다.
 *   서식은 Prettier 가 맡는다 — eslint-config-prettier 로 서식 규칙을 끈다.
 */
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

/** 도입 시점에 기존 코드에서 이미 걸린 규칙 — 오류가 아니라 경고로 시작 */
const STARTED_AS_WARN = {
  // 9곳 — 폴링·키오스크 장바구니 복원 등. 고치면 화면 동작이 바뀌어 브라우저 확인과 함께 한다
  "react-hooks/set-state-in-effect": "warn",
  // 2곳 — app/app/devices/page.tsx 의 Date.now(). 서버 컴포넌트라 요청마다 한 번 계산된다
  "react-hooks/purity": "warn",
  // 1곳 — components/marketing/home/pricing.tsx 의 `/` 순환 링크. /pricing 정리(S4-2)에서 함께 고친다
  "@next/next/no-html-link-for-pages": "warn",
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  { rules: STARTED_AS_WARN },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    "claude/**",
    ".claude/**",
    "test-results/**",
    "playwright-report/**",
    "public/**",
    "drizzle/**",
    "tests/fixtures/*.html",
  ]),
]);
