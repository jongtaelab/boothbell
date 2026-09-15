/**
 * 실행 후: 이번에 만든 E2E 부스·관리자 정리.
 * 실패 원인을 DB 에서 직접 보려면 E2E_KEEP_DATA=1 로 정리를 건너뛴다 (다음 실행의 global-setup 이 지운다).
 */
import { cleanupE2eData, closeDb } from "./fixtures/db";

export default async function globalTeardown(): Promise<void> {
  if (process.env.E2E_KEEP_DATA === "1") return;
  try {
    await cleanupE2eData();
  } finally {
    await closeDb();
  }
}
