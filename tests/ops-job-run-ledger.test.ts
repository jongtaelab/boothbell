/**
 * 실행 원장 쓰기가 실패해도 cron 잡은 돈다 (2026-09-15 develop 병합 검증에서 발견).
 *
 * 앱을 SQL(0014)보다 먼저 배포하면 ops_job_run 테이블이 없다. 예전에는 원장 INSERT 실패가 잡 전체를 막아
 * 전화번호 파기·탈퇴 처리가 SQL 적용 때까지 멈출 수 있었다. 원장은 관측용이라 잡을 막으면 안 된다.
 *
 * ★ 이 파일은 운영 system 관문을 통째로 가짜로 바꾼다 — 다른 테스트와 모듈을 섞지 않도록 파일을 나눴다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ops/system", () => ({
  opsSystem: async () => {
    throw Object.assign(new Error('relation "ops_job_run" does not exist'), { name: "PostgresError" });
  },
}));

describe("실행 원장 장애와 잡", () => {
  afterEach(() => vi.restoreAllMocks());

  it("원장 시작 기록이 실패해도 잡을 한 번 실행하고 결과를 돌려준다", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { runJob } = await import("@/lib/ops/job-run");
    let ran = 0;
    const ok = await runJob("purge-phones", async (runId) => {
      ran += 1;
      expect(runId).toBeNull();
      return { processed: 4 };
    });
    expect(ran).toBe(1);
    expect(ok).toMatchObject({ ok: true, runId: null, outcome: { processed: 4 } });
    const lines = logged.mock.calls.map((c) => String(c[0])).join("\n");
    expect(lines).toContain('"opsLedger":"start"');
    // 원문 메시지(relation 이름 등)는 남기지 않는다
    expect(lines).not.toContain("does not exist");
  });

  it("잡 자체가 실패하면 실패 코드를 돌려준다 (원장이 없어도)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { runJob } = await import("@/lib/ops/job-run");
    const failed = await runJob("purge-phones", async () => {
      throw new Error("job broke 01012345678");
    });
    expect(failed).toEqual({ ok: false, runId: null, errorCode: "Error" });
  });
});
