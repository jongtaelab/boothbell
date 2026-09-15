/**
 * 브라우저 E2E 의 환경 판정 — 로컬 일회용 DB 가 아니면 **한 줄도 실행하지 않는다.**
 *
 * vitest 의 실 DB 판정(`tests/helpers/db-guard.ts` decideTestDatabase)을 그대로 쓰고,
 * E2E 는 한 단계 더 좁힌다: 허용 목록의 Supabase 개발 프로젝트라도 거부한다.
 *   - E2E 는 소유자 연결(DIRECT_URL)로 부스·계정·관리자를 만들고 지운다
 *   - 앱 서버가 같은 DB 에 붙어 감사 로그를 남긴다 (지울 수 없다)
 * → 개발 DB 에서 돌리려면 이 판정을 바꾸는 별도 결정이 먼저 필요하다 (03 §2 실행 원칙).
 *
 * 외부 발송 키(알리고·Resend·그로블)는 E2E 프로세스와 앱 서버 양쪽에서 비운다.
 * 앱은 키가 없으면 발송하지 않는다(fail-closed) — lib/notify/config.ts · lib/mail/send.ts.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { decideTestDatabase, describeTarget } from "../../helpers/db-guard";

/** 앱 서버·테스트 어느 쪽에도 넘기지 않는 외부 연동 키 */
export const EXTERNAL_KEYS = [
  "ALIGO_API_KEY", "ALIGO_USER_ID", "ALIGO_SENDER", "SMS_DELIVERY_ENABLED", "ALIGO_TEST_MODE",
  "RESEND_API_KEY", "MAIL_FROM",
  "GROBLE_WEBHOOK_SECRET", "GROBLE_WEBHOOK_SECRET_PREVIOUS",
  "CRON_SECRET", "ADMIN_EMAIL", "ADMIN_PASSWORD_HASH", "ADMIN_TOTP_SECRET",
] as const;

export function loadE2eEnv(): void {
  const file = resolve(__dirname, "../../../.env.local");
  if (existsSync(file)) {
    // 이미 환경에 있는 값이 우선이다 (process.loadEnvFile 은 덮어쓰지 않는다)
    process.loadEnvFile(file);
  }
  for (const key of EXTERNAL_KEYS) delete process.env[key];
}

export function assertLocalE2eDatabase(env: NodeJS.ProcessEnv = process.env): void {
  const decision = decideTestDatabase(env);
  if (!decision.allowed) throw new Error(`E2E 를 실행하지 않습니다 — ${decision.reason}`);
  const app = describeTarget(env.DATABASE_URL);
  const owner = describeTarget(env.DIRECT_URL);
  if (app?.kind !== "local" || owner?.kind !== "local") {
    throw new Error("E2E 는 로컬 일회용 DB(localhost)에서만 실행합니다. DATABASE_URL · DIRECT_URL 을 확인하세요.");
  }
  if (new URL(env.DATABASE_URL!).pathname !== new URL(env.DIRECT_URL!).pathname) {
    throw new Error("DATABASE_URL 과 DIRECT_URL 이 서로 다른 데이터베이스를 가리킵니다.");
  }
  for (const key of ["SESSION_SECRET", "ENCRYPTION_KEY", "ADMIN_SESSION_SECRET"] as const) {
    if ((env[key]?.length ?? 0) < 32) throw new Error(`${key} 가 없거나 32자 미만입니다 (.env.local).`);
  }
}

/** 한 번의 실행을 구분하는 값. 설정 파일이 처음 읽힐 때 정하고 워커가 물려받는다. */
export function runId(): string {
  if (!process.env.E2E_RUN_ID) {
    process.env.E2E_RUN_ID = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }
  return process.env.E2E_RUN_ID;
}

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3107);
export const BASE_URL = `http://localhost:${E2E_PORT}`;
