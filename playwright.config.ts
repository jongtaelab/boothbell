/**
 * 브라우저 E2E — `npm run test:e2e`
 *
 * - 로컬 일회용 DB 에서만 돈다 (tests/e2e/fixtures/env.ts 가 판정). 운영·Supabase 주소면 시작하지 않는다.
 * - 앱은 `next build` + `next start` 로 띄운다. 운영과 같은 쿠키(`__Host-`·Secure)·스트리밍 동작을 본다.
 *   이미 빌드했으면 E2E_SKIP_BUILD=1 로 빌드를 건너뛴다.
 * - 워커 1개 — 테스트가 같은 DB 를 쓴다. 각 spec 은 자기 부스를 새로 만든다.
 * - trace · screenshot · video 는 실패했을 때만 남긴다. 가짜 계좌·가짜 코드만 쓰지만,
 *   실패 산출물(test-results/ · playwright-report/)은 커밋하지 않는다 (.gitignore).
 * - 요청마다 `x-forwarded-for: e2e-<실행ID>` 를 붙인다. IP 기준 제한(로그인·페어링·관리자)이
 *   실행끼리 쌓이지 않고, 남는 감사 로그가 E2E 것임을 알 수 있다.
 */
import { defineConfig, devices } from "@playwright/test";
import { assertLocalE2eDatabase, BASE_URL, E2E_PORT, EXTERNAL_KEYS, loadE2eEnv, runId } from "./tests/e2e/fixtures/env";

loadE2eEnv();
assertLocalE2eDatabase();
const RUN = runId();

const serverEnv: Record<string, string> = { E2E_RUN_ID: RUN };
// .env.local 에 외부 연동 키가 들어 있어도 앱 서버가 읽지 않게 빈 값으로 먼저 채운다 (Next 는 이미 있는 값을 덮어쓰지 않는다)
for (const key of EXTERNAL_KEYS) serverEnv[key] = "";

const start = `npx next start -p ${E2E_PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: {
    baseURL: BASE_URL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    extraHTTPHeaders: { "x-forwarded-for": `e2e-${RUN}` },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: process.env.E2E_SKIP_BUILD === "1" ? start : `npm run build && ${start}`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: "pipe",
    stderr: "pipe",
    env: serverEnv,
  },
});
