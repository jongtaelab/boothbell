import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasOwnerDatabase, loadEnvLocal } from "./helpers/env";
import { requestEmailVerification, verifyEmail } from "@/lib/auth/email-verification";
loadEnvLocal();

describe.skipIf(!hasOwnerDatabase())("이메일 인증 — 실 DB, 발송 없음", { timeout: 30000 }, () => {
  let owner: ReturnType<typeof postgres>;
  const boothId = randomUUID();
  const meta = { ip: `test-email-${randomUUID()}`, userAgent: "test" };
  const ids: string[] = [];
  beforeAll(async () => {
    owner = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false });
    await owner`INSERT INTO booth (id,name,slug) VALUES (${boothId},'메일 검증',${boothId})`;
  });
  afterAll(async () => {
    await owner`DELETE FROM booth WHERE id=${boothId}`;
    await owner.end();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });
  async function fixture() {
    const accountId = randomUUID(); ids.push(accountId);
    await owner`INSERT INTO account (id,booth_id,email,password_hash,role,name) VALUES (${accountId},${boothId},${`${accountId}@example.invalid`},'test-hash','staff','검증')`;
    return { boothId, accountId, sessionId: randomUUID(), role: "staff", emailVerified: false, boothStatus: "setup", entitlement: "none" } as const;
  }
  it("재발송하면 이전 링크 무효, 동시 사용은 한 번만 성공", async () => {
    const session = await fixture();
    const first = await requestEmailVerification(session, meta);
    const second = await requestEmailVerification(session, meta);
    expect(first).not.toBeNull(); expect(second).not.toBeNull();
    expect(await verifyEmail(first!.token, meta)).toMatchObject({ ok: false });
    const result = await Promise.all([verifyEmail(second!.token, meta), verifyEmail(second!.token, meta)]);
    expect(result.filter((row) => row.ok)).toHaveLength(1);
    const [row] = await owner`SELECT email_verified FROM account WHERE id=${session.accountId}`;
    expect(row?.email_verified).toBe(true);
    expect(await requestEmailVerification(session, meta)).toBeNull();
    const logs = await owner`SELECT * FROM audit_log WHERE target_id=${session.accountId}`;
    expect(JSON.stringify(logs)).not.toContain(second!.token);
  });
  it("동시 재발송 8개는 3개로 제한하고 유효 링크는 하나만 남긴다", async () => {
    const session = await fixture();
    const requests = await Promise.all(Array.from({ length: 8 }, () => requestEmailVerification(session, meta)));
    expect(requests.filter(Boolean)).toHaveLength(3);
    const [count] = await owner`SELECT count(*)::int AS n FROM email_verification WHERE account_id=${session.accountId} AND used_at IS NULL`;
    expect(count?.n).toBe(1);
  });
  it("만료·잘못된 링크·탈퇴 진행 중 계정은 인증하지 않는다", async () => {
    const session = await fixture();
    const pending = await requestEmailVerification(session, meta);
    await owner`UPDATE email_verification SET expires_at=now()-interval '1 second' WHERE account_id=${session.accountId}`;
    expect(await verifyEmail(pending!.token, meta)).toMatchObject({ ok: false });
    expect(await verifyEmail("invalid", meta)).toMatchObject({ ok: false });
    await owner`UPDATE account SET deletion_requested_at=now() WHERE id=${session.accountId}`;
    expect(await requestEmailVerification(session, meta)).toBeNull();
  });
});
