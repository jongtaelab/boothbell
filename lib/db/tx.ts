/**
 * 트랜잭션 + 세션 컨텍스트.
 *
 * ★ 이 파일이 부스 격리의 중심이다.
 *
 * Supavisor transaction mode 에서는 커넥션이 요청마다 바뀔 수 있다.
 * `SET`(세션 단위)을 쓰면 컨텍스트가 엉뚱한 요청에 남거나 사라져서
 * **격리가 조용히 깨진다** — 에러도 안 나고 남의 부스 데이터가 보인다.
 * 그래서 모든 테넌트 접근은 트랜잭션 안에서 `SET LOCAL` 로 감싼다.
 *
 * 규칙
 *  1. 테넌트 데이터에 닿는 코드는 반드시 withBooth() 안에서 실행한다.
 *  2. withBooth 밖에서 db 를 직접 쓰지 않는다. (tests/isolation.test.ts 가 막는다)
 *  3. 커밋 후에 문자 발송 같은 외부 호출을 한다. 트랜잭션 안에서 하지 않는다.
 */
import { sql } from "drizzle-orm";
import { getDb, type Db } from "./client";
import { DomainError, type ActorContext, type BoothContext } from "./context";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** 부스 컨텍스트로 트랜잭션을 연다. RLS 가 booth_id 를 강제한다. */
export async function withBooth<T>(
  ctx: BoothContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return getDb().transaction(async (tx) => {
    if (ctx.type === "kiosk") {
      // 자주 호출되는 구매자 상태 조회는 컨텍스트 4개를 한 번의 왕복으로 설정한다.
      // true는 모두 transaction-local. 풀러의 다음 요청에 남지 않는다.
      await tx.execute(sql`SELECT
        set_config('app.actor_type', ${ctx.type}, true),
        set_config('app.booth_id', ${ctx.boothId}, true),
        set_config('app.kiosk_mode', ${ctx.mode}, true),
        set_config('app.kiosk_id', ${ctx.kioskId}, true)`);
    } else {
      await tx.execute(
        sql`SELECT set_config('app.actor_type', ${ctx.type}, true)`,
      );
      await tx.execute(
        sql`SELECT set_config('app.booth_id', ${ctx.boothId}, true)`,
      );
      await tx.execute(
        sql`SELECT set_config('app.account_id', ${ctx.accountId}, true)`,
      );
      await tx.execute(
        sql`SELECT set_config('app.account_role', ${ctx.role}, true)`,
      );
    }
    return fn(tx);
  });
}

/**
 * 슈퍼어드민 트랜잭션.
 * 전용 gateway가 세션을 재검증하고 조회·제한된 command를 수행한다. 계좌·비밀번호·전화번호를 수정하지 않는다.
 * 모든 호출이 사유와 함께 감사 로그에 남는다.
 *
 * ★ 2026-09-15 (W9-1) — 세션 토큰 해시도 넘긴다. 슈퍼어드민 RLS 정책은 actor_type 설정만 믿지 않고
 *   app_superadmin_live() 로 그 해시가 살아 있는 세션인지 확인한다. 해시가 없거나 폐기·만료된 세션이면 0행.
 */
export async function withSuperadmin<T>(
  ctx: Extract<ActorContext, { type: "superadmin" }>,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  if (!ctx.reason?.trim()) {
    throw new DomainError("슈퍼어드민 조회에는 사유가 필요합니다.", { code: "REASON_REQUIRED" });
  }
  if (!/^[0-9a-f]{64}$/.test(ctx.sessionTokenHash ?? "")) {
    throw new DomainError("관리자 로그인이 필요합니다.", { code: "ADMIN_SESSION_REQUIRED", status: 401 });
  }
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT
      set_config('app.actor_type', 'superadmin', true),
      set_config('app.superadmin_id', ${ctx.superadminId}, true),
      set_config('app.admin_session_hash', ${ctx.sessionTokenHash}, true)`);
    return fn(tx);
  });
}

/**
 * 시스템 트랜잭션 — 웹훅 수신, 만료 처리 등 부스에 속하지 않는 작업.
 * 테넌트 테이블에 손대지 않는다.
 */
export async function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.actor_type', 'system', true)`);
    return fn(tx);
  });
}
