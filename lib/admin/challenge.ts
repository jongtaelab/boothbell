import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/tx";
import { adminEmailChallenge } from "@/lib/db/schema";
import { hashAdminSecret } from "./token";
import {
  CODE_MINUTES,
  MAX_ATTEMPTS,
  MAX_SENDS,
  RESEND_SECONDS,
  newChallengeToken,
  newEmailCode,
  sameHash,
  validChallengeToken,
  validEmailCode,
  type ChallengePurpose,
} from "./email-code";

/**
 * 이메일 코드 대기 상태를 다루는 트랜잭션 조각 (2026-09-16 · D-091).
 *
 * 로그인 · 복구 코드 재발급 · 비밀번호 변경이 같은 규칙을 쓴다.
 * 부르는 쪽이 adminSystem(...) 안에서 tx 를 넘긴다 — 여기서 직접 db 를 잡지 않는다.
 *
 * ★ 코드 해시는 그 challenge 의 해시를 앞에 붙여 만든다. 같은 6자리라도 다른 요청에서는 다른 해시다.
 *   (토큰이 아니라 challenge 해시를 쓴다 — 로그인은 쿠키의 토큰으로, 이미 로그인한 관리자는
 *    자기 adminId 로 같은 행을 찾는다. 둘 다 행에 적힌 challenge 해시를 알 수 있다.)
 * ★ 실패는 전부 같은 모양(null)으로 돌려준다 — 무엇이 틀렸는지 부르는 쪽도 모른다.
 */

const codeHash = (challengeHash: string, code: string) => hashAdminSecret(`${challengeHash}:${code}`, "email_code");

/** 대기 중인(아직 안 쓰고 안 죽은) 같은 용도의 challenge 를 모두 폐기한다. */
async function revokePending(tx: Tx, adminId: string, purpose: ChallengePurpose) {
  await tx
    .update(adminEmailChallenge)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(adminEmailChallenge.adminId, adminId),
        eq(adminEmailChallenge.purpose, purpose),
        isNull(adminEmailChallenge.usedAt),
        isNull(adminEmailChallenge.revokedAt),
      ),
    );
}

/** 새 코드를 발급한다. 이전에 보낸 코드는 즉시 죽는다 — 살아 있는 코드는 언제나 하나뿐이다. */
export async function issueChallenge(
  tx: Tx,
  input: { adminId: string; purpose: ChallengePurpose; ip?: string | null },
): Promise<{ token: string; code: string; expiresAt: Date }> {
  await revokePending(tx, input.adminId, input.purpose);
  const token = newChallengeToken();
  const code = newEmailCode();
  const challengeHash = hashAdminSecret(token, "challenge");
  const expiresAt = new Date(Date.now() + CODE_MINUTES * 60 * 1000);
  await tx.insert(adminEmailChallenge).values({
    adminId: input.adminId,
    purpose: input.purpose,
    challengeHash,
    codeHash: codeHash(challengeHash, code),
    expiresAt,
    ip: input.ip ?? null,
  });
  return { token, code, expiresAt };
}

type Live = {
  id: string;
  adminId: string;
  attempts: number;
  sentCount: number;
  codeHash: string;
  challengeHash: string;
};

/** 살아 있는 대기 상태를 잠그고 가져온다. 만료·사용·폐기된 것은 없는 것과 같다. */
async function lockLive(tx: Tx, match: ReturnType<typeof eq>, purpose: ChallengePurpose): Promise<Live | null> {
  const [row] = await tx
    .select({
      id: adminEmailChallenge.id,
      adminId: adminEmailChallenge.adminId,
      attempts: adminEmailChallenge.attempts,
      sentCount: adminEmailChallenge.sentCount,
      codeHash: adminEmailChallenge.codeHash,
      challengeHash: adminEmailChallenge.challengeHash,
    })
    .from(adminEmailChallenge)
    .where(
      and(
        match,
        eq(adminEmailChallenge.purpose, purpose),
        isNull(adminEmailChallenge.usedAt),
        isNull(adminEmailChallenge.revokedAt),
        gt(adminEmailChallenge.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .for("update")
    .limit(1);
  return row ?? null;
}

const byToken = (token: string) => eq(adminEmailChallenge.challengeHash, hashAdminSecret(token, "challenge"));
const byAdmin = (adminId: string) => eq(adminEmailChallenge.adminId, adminId);

/**
 * 코드를 확인하고 **한 번만** 통과시킨다.
 * 틀리면 시도 수를 올리고, MAX_ATTEMPTS 에 닿으면 그 challenge 를 폐기한다(처음부터 다시).
 */
async function consume(tx: Tx, row: Live | null, code: string): Promise<{ adminId: string } | null> {
  if (!row) return null;
  if (row.attempts >= MAX_ATTEMPTS) {
    await tx
      .update(adminEmailChallenge)
      .set({ revokedAt: sql`now()` })
      .where(eq(adminEmailChallenge.id, row.id));
    return null;
  }
  if (!sameHash(row.codeHash, codeHash(row.challengeHash, code))) {
    const attempts = row.attempts + 1;
    await tx
      .update(adminEmailChallenge)
      .set({ attempts, ...(attempts >= MAX_ATTEMPTS ? { revokedAt: sql`now()` } : {}) })
      .where(eq(adminEmailChallenge.id, row.id));
    return null;
  }
  await tx
    .update(adminEmailChallenge)
    .set({ usedAt: sql`now()` })
    .where(eq(adminEmailChallenge.id, row.id));
  return { adminId: row.adminId };
}

/** 로그인 2단계 — 쿠키의 challenge 토큰으로 찾는다 (아직 로그인 전이라 adminId 를 모른다). */
export async function consumeChallenge(
  tx: Tx,
  input: { token: string; code: string; purpose: ChallengePurpose },
): Promise<{ adminId: string } | null> {
  if (!validChallengeToken(input.token) || !validEmailCode(input.code)) return null;
  return consume(tx, await lockLive(tx, byToken(input.token), input.purpose), input.code);
}

/** 이미 로그인한 관리자의 재확인(복구 코드 재발급 · 비밀번호 변경) — 자기 adminId 로 찾는다. */
export async function consumeChallengeForAdmin(
  tx: Tx,
  input: { adminId: string; code: string; purpose: ChallengePurpose },
): Promise<{ adminId: string } | null> {
  if (!validEmailCode(input.code)) return null;
  return consume(tx, await lockLive(tx, byAdmin(input.adminId), input.purpose), input.code);
}

/**
 * 같은 challenge 로 새 코드를 보낸다. 이전 코드는 즉시 무효.
 *
 * ★ 시도 수(attempts)는 **초기화하지 않는다.** 초기화하면 재발송만 눌러 추측을 무한히 늘릴 수 있다.
 */
export async function resendChallenge(
  tx: Tx,
  input: { token: string; purpose: ChallengePurpose },
): Promise<{ code: string; adminId: string } | null> {
  if (!validChallengeToken(input.token)) return null;
  const row = await lockLive(tx, byToken(input.token), input.purpose);
  if (!row || row.sentCount >= MAX_SENDS) return null;
  const code = newEmailCode();
  // 간격 조건을 UPDATE 의 WHERE 에 둔다 — 두 요청이 동시에 와도 한 쪽만 새 코드를 얻는다.
  const [fresh] = await tx
    .update(adminEmailChallenge)
    .set({ codeHash: codeHash(row.challengeHash, code), sentCount: row.sentCount + 1, lastSentAt: sql`now()` })
    .where(
      and(
        eq(adminEmailChallenge.id, row.id),
        sql`${adminEmailChallenge.lastSentAt} < now() - (${RESEND_SECONDS} || ' seconds')::interval`,
      ),
    )
    .returning({ id: adminEmailChallenge.id });
  if (!fresh) return null;
  return { code, adminId: row.adminId };
}
