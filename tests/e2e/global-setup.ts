/**
 * 실행 전: 대상 DB 판정 → 지난 실행이 남긴 E2E 행 정리.
 * 지난 실행이 중간에 죽었어도 접두사 행만 지우므로 다른 데이터는 남는다.
 */
import { cleanupE2eData, closeDb } from "./fixtures/db";
import { assertLocalE2eDatabase } from "./fixtures/env";

export default async function globalSetup(): Promise<void> {
  assertLocalE2eDatabase();
  try {
    const removed = await cleanupE2eData();
    if (removed.booths || removed.admins) {
      console.log(`[e2e] 지난 실행의 E2E 데이터 정리 — 부스 ${removed.booths} · 관리자 ${removed.admins}`);
    }
  } finally {
    await closeDb();
  }
}
