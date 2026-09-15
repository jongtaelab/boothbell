/**
 * 운영 엔드포인트 smoke — 실제 `next build` + `next start` 서버에서 (2026-09-15 · 운영 검증 C · D)
 *
 * E2E 서버는 CRON_SECRET 을 일부러 비운다 (fixtures/env.ts EXTERNAL_KEYS). 그래서 모든 cron 과 heartbeat 는
 * **503 으로 닫혀 있어야** 한다 — 비밀이 없는 배포에서 파기·감시 잡을 아무나 부를 수 없다는 증거.
 * 추측한 비밀·cron 비밀로 heartbeat 를 부르는 것도 열리지 않는다. 공개 /api/health 는 숫자만 준다.
 */
import { expect, test } from "@playwright/test";

const CRON_ROUTES = [
  "/api/cron/purge-phones",
  "/api/cron/integrity",
  "/api/cron/process-withdrawals",
  "/api/cron/process-notifications",
  "/api/cron/process-retention",
  "/api/cron/monitor-jobs",
];

test("cron 6개와 외부 heartbeat 는 비밀이 없는 서버에서 503 으로 닫혀 있고 이유를 흘리지 않는다", async ({ request }) => {
  for (const path of [...CRON_ROUTES, "/api/health/jobs"]) {
    const attempts: Record<string, string>[] = [{}, { authorization: "Bearer guessed-secret-000000000" }];
    for (const headers of attempts) {
      const response = await request.get(path, { headers });
      expect(response.status(), `${path} ${JSON.stringify(headers)}`).toBe(503);
      expect(await response.json()).toEqual({ ok: false, error: "unavailable" });
    }
  }
});

test("공개 헬스체크는 DB 생존과 시간만 돌려준다", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(Object.keys(body).sort()).toEqual(["db", "ms", "ok"]);
  expect(body).toMatchObject({ ok: true, db: true });
  expect(response.headers()["cache-control"]).toContain("no-store");
});
