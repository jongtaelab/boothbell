/**
 * ★ 인증 흐름 — 실 DB 로 가입부터 재설정까지.
 *
 * 이 작업의 합격선은 마지막 describe 다 (02 §1-5):
 *   **실제로 가입·로그인한 두 부스가 서로를 못 본다.**
 *
 * 앱이 쓰는 함수(requestSignUpCode · confirmSignUp · logIn · resolveSession · requestPasswordReset · resetPassword)를
 * 그대로 부른다. 메일은 보내지 않는다 — 가입 코드·재설정 링크는 보낼 내용만 돌려준다.
 * 가입 코드 자체의 규칙(시도·재발송·미인증 계정 대체)은 tests/signup-code.test.ts 가 본다.
 *
 * 만료처럼 **앱 역할로는 일부러 못 하게 막아둔 조작**(expires_at 변경)은
 * DIRECT_URL(소유자) 연결로만 흉내 낸다. 그 연결은 준비에만 쓰고 검증에는 쓰지 않는다.
 *
 * 테스트 데이터: 이메일 `*@example.invalid` · 부스는 끝나면 지운다 (계정·세션·링크는 CASCADE).
 * 감사 로그는 지울 수 없어 남는다 — IP 칸이 `test-…` 인 줄들이다.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { hasOwnerDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();
const HAS_DB = hasOwnerDatabase() && !!process.env.SESSION_SECRET;
if (!HAS_DB) {
  console.warn("\n⚠️  인증 흐름 테스트를 건너뜁니다 — 허용된 테스트 DB(TEST_DB_ALLOWED_REFS) · SESSION_SECRET 이 없습니다. 건너뛴 것은 통과가 아닙니다.\n");
}

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const meta = { ip: `test-${RUN}`, userAgent: "vitest" };
const mail = (who: string) => `t-${RUN}-${who}@example.invalid`;
const PW = "correct-horse-1";
const createdBooths: string[] = [];

type Owner = import("postgres").Sql;
let owner: Owner;

describe.skipIf(!HAS_DB)("인증 흐름 — 실 DB", { timeout: 30_000 }, () => {
  beforeAll(async () => {
    const postgres = (await import("postgres")).default;
    owner = postgres(process.env.DIRECT_URL || "", { max: 1, prepare: false });
  });

  afterAll(async () => {
    if (createdBooths.length) {
      const { withSystem } = await import("@/lib/db/tx");
      await withSystem(async (tx) => {
        for (const id of createdBooths) await tx.execute(sql`DELETE FROM booth WHERE id = ${id}`);
      });
    }
    await owner?.end({ timeout: 5 });
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  async function newOwner(who: string) {
    const { requestSignUpCode, confirmSignUp } = await import("@/lib/auth/sign-up");
    const { resolveSession } = await import("@/lib/auth/session");
    const req = await requestSignUpCode({ eventKind: "other", email: mail(who), password: PW, boothName: `테스트 ${who}` }, meta);
    if (!req.ok) throw new Error(`가입 코드 요청 실패: ${req.error}`);
    const r = await confirmSignUp(req.challengeToken, req.mail.code, meta);
    if (!r.ok) throw new Error(`가입 실패: ${r.error}`);
    const s = await resolveSession(r.token);
    if (!s) throw new Error("가입 직후 세션이 없습니다");
    createdBooths.push(s.boothId);
    return { token: r.token, s };
  }

  /* ── 스키마 ──────────────────────────────────────────────────────── */

  it("schema.ts 와 DB 컬럼이 같다 — 테이블을 손으로 쓴 SQL 로 만들었으니 어긋나면 안 된다", async () => {
    const { session, passwordReset } = await import("@/lib/db/schema");
    for (const table of [session, passwordReset]) {
      const cfg = getTableConfig(table);
      const expected = cfg.columns.map((c) => `${c.name}:${c.notNull ? "NN" : "null"}`).sort();
      const rows = await owner<{ column_name: string; is_nullable: string }[]>`
        SELECT column_name, is_nullable FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = ${cfg.name}`;
      const actual = rows.map((r) => `${r.column_name}:${r.is_nullable === "NO" ? "NN" : "null"}`).sort();
      expect(actual, `${cfg.name} 컬럼이 schema.ts 와 다릅니다 (drizzle/0003_auth.sql 확인)`).toEqual(expected);
    }
  });

  /* ── A1 가입 ─────────────────────────────────────────────────────── */

  it("코드를 맞히면 부스 + owner(인증 완료) + 세션이 생긴다", async () => {
    const { s } = await newOwner("signup");
    expect(s.role).toBe("owner");
    expect(s.boothStatus).toBe("setup");
    expect(s.emailVerified, "가입 코드로 만든 계정은 인증 완료여야 합니다").toBe(true);
  });

  it("코드를 요청만 하면 부스·계정은 생기지 않는다", async () => {
    const { requestSignUpCode } = await import("@/lib/auth/sign-up");
    const boothName = `요청만 ${RUN}`;
    const req = await requestSignUpCode({ eventKind: "other", email: mail("pending"), password: PW, boothName }, meta);
    expect(req.ok).toBe(true);
    const [b] = await owner<{ c: number }[]>`SELECT count(*)::int AS c FROM booth WHERE name = ${boothName}`;
    const [a] = await owner<{ c: number }[]>`SELECT count(*)::int AS c FROM account WHERE email = ${mail("pending")}`;
    expect(b?.c).toBe(0);
    expect(a?.c).toBe(0);
  });

  it("같은 이메일(대소문자만 다름)은 코드 요청부터 거부되고, 부스도 남지 않는다", async () => {
    await newOwner("dup");
    const { requestSignUpCode, SIGNUP_EMAIL_TAKEN } = await import("@/lib/auth/sign-up");
    const boothName = `중복검사 ${RUN}`;
    const r = await requestSignUpCode({ eventKind: "other", email: mail("dup").toUpperCase(), password: PW, boothName }, meta);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.field).toBe("email");
    expect(!r.ok && r.error).toBe(SIGNUP_EMAIL_TAKEN);
    const [row] = await owner<{ c: number }[]>`SELECT count(*)::int AS c FROM booth WHERE name = ${boothName}`;
    expect(row?.c, "가입 실패했는데 부스가 남았습니다").toBe(0);
  });

  /* ── A2 로그인 · 세션 ─────────────────────────────────────────────── */

  it("틀린 비밀번호와 없는 이메일을 구분해 알려준다 (D-092) — 세션은 둘 다 없다", async () => {
    await newOwner("login");
    const { logIn, LOGIN_NO_ACCOUNT, LOGIN_WRONG_PASSWORD } = await import("@/lib/auth/log-in");
    const wrong = await logIn({ email: mail("login"), password: "wrong-password" }, meta);
    const none = await logIn({ email: mail("nobody"), password: PW }, meta);
    expect(wrong).toEqual({ ok: false, reason: "wrong_password", field: "password", error: LOGIN_WRONG_PASSWORD });
    expect(none).toEqual({ ok: false, reason: "no_account", field: "email", error: LOGIN_NO_ACCOUNT });
  });

  it("인증 안 된 예전 계정은 비밀번호가 맞아도 세션을 만들지 않는다 — owner 는 다시 가입, staff 는 재초대 안내", async () => {
    const { withSystem } = await import("@/lib/db/tx");
    const { hashPassword } = await import("@/lib/auth/password");
    const { logIn, LOGIN_UNVERIFIED_OWNER, LOGIN_UNVERIFIED_STAFF } = await import("@/lib/auth/log-in");
    const hash = await hashPassword(PW);
    const boothId = await withSystem(async (tx) => {
      const rows = await tx.execute(sql`INSERT INTO booth (name, slug) VALUES (${`예전 가입 ${RUN}`}, ${`legacy-${RUN}`}) RETURNING id`);
      const id = (rows as unknown as { id: string }[])[0]!.id;
      await tx.execute(sql`INSERT INTO account (booth_id, email, password_hash, role, name) VALUES
        (${id}, ${mail("legacy-owner")}, ${hash}, 'owner', 'o'), (${id}, ${mail("legacy-staff")}, ${hash}, 'staff', 's')`);
      return id;
    });
    createdBooths.push(boothId);
    const [before] = await owner<{ c: number }[]>`SELECT count(*)::int AS c FROM session WHERE booth_id = ${boothId}`;
    expect(await logIn({ email: mail("legacy-owner"), password: PW }, meta))
      .toEqual({ ok: false, reason: "unverified_owner", error: LOGIN_UNVERIFIED_OWNER });
    expect(await logIn({ email: mail("legacy-staff"), password: PW }, meta))
      .toEqual({ ok: false, reason: "unverified_staff", error: LOGIN_UNVERIFIED_STAFF });
    // 비밀번호가 틀리면 인증 여부를 알려주지 않는다 — 그냥 틀린 비밀번호
    expect(await logIn({ email: mail("legacy-owner"), password: "wrong-password" }, meta)).toMatchObject({ reason: "wrong_password" });
    const [after] = await owner<{ c: number }[]>`SELECT count(*)::int AS c FROM session WHERE booth_id = ${boothId}`;
    expect(after?.c, "인증 안 된 계정에 세션이 생겼습니다").toBe(before?.c);
  });

  it("맞으면 새 세션 · 로그아웃하면 그 세션만 끊긴다", async () => {
    const first = await newOwner("logout");
    const { logIn } = await import("@/lib/auth/log-in");
    const { resolveSession, revokeSession } = await import("@/lib/auth/session");
    const r = await logIn({ email: mail("logout"), password: PW }, meta);
    expect(r.ok).toBe(true);
    const s2 = await resolveSession(r.ok ? r.token : "");
    expect(s2?.boothId).toBe(first.s.boothId);

    await revokeSession(s2!, meta);
    expect(await resolveSession(r.ok ? r.token : "")).toBeNull();
    expect(await resolveSession(first.token), "다른 기기의 세션까지 끊겼습니다").not.toBeNull();
  });

  it("모르는 토큰 · 모양이 틀린 토큰 · 만료된 세션은 null", async () => {
    const { token, s } = await newOwner("expire");
    const { resolveSession } = await import("@/lib/auth/session");
    const { newToken } = await import("@/lib/auth/token");
    expect(await resolveSession(newToken())).toBeNull();
    expect(await resolveSession("not-a-token")).toBeNull();
    expect(await resolveSession(undefined)).toBeNull();
    await owner`UPDATE session SET expires_at = now() - interval '1 second' WHERE id = ${s.sessionId}`;
    expect(await resolveSession(token)).toBeNull();
  });

  it("정지된 부스 — owner 는 들어오고(자기 데이터 회수) staff 는 막힌다 (04 §3)", async () => {
    const { token, s } = await newOwner("suspend");
    const { withSystem } = await import("@/lib/db/tx");
    const { hashPassword } = await import("@/lib/auth/password");
    const { logIn } = await import("@/lib/auth/log-in");
    const { resolveSession } = await import("@/lib/auth/session");
    const staffHash = await hashPassword(PW);
    await withSystem(async (tx) => {
      // 팀 초대로 들어온 staff 는 인증 완료 상태다 (D-088) — 인증 안 된 계정은 로그인 자체가 막힌다 (D-092)
      await tx.execute(sql`INSERT INTO account (booth_id, email, password_hash, role, name, email_verified)
                           VALUES (${s.boothId}, ${mail("suspend-staff")}, ${staffHash}, 'staff', 'staff', true)`);
    });
    const staff = await logIn({ email: mail("suspend-staff"), password: PW }, meta);
    expect(staff.ok, "정지 전 staff 로그인").toBe(true);

    await withSystem((tx) => tx.execute(sql`UPDATE booth SET status = 'suspended' WHERE id = ${s.boothId}`));
    expect((await resolveSession(token))?.role, "owner 는 정지돼도 들어온다").toBe("owner");
    expect(await resolveSession(staff.ok ? staff.token : ""), "정지된 부스의 staff 세션이 살아 있습니다").toBeNull();
    const again = await logIn({ email: mail("suspend-staff"), password: PW }, meta);
    expect(again.ok).toBe(false);
    expect(!again.ok && again.error).toMatch(/정지/);
  });

  it("IP 기준 제한 — 실패가 쌓이면 기다리게 한다 (계정은 잠그지 않는다)", async () => {
    const { withSystem } = await import("@/lib/db/tx");
    const { LIMITS } = await import("@/lib/auth/throttle");
    const { logIn } = await import("@/lib/auth/log-in");
    const busyIp = { ip: `test-${RUN}-busy`, userAgent: "vitest" };
    await withSystem(async (tx) => {
      for (let i = 0; i <= LIMITS.loginFailures.free; i++) {
        await tx.execute(sql`INSERT INTO audit_log (actor_type, action, ip) VALUES ('system', 'auth.login_failed', ${busyIp.ip})`);
      }
    });
    const r = await logIn({ email: mail("whatever"), password: PW }, busyIp);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.retryAfter).toBeGreaterThan(0);
    // 다른 IP 는 영향 없다 — 같은 계정이라도 (계정 잠금이 아니다)
    const other = await logIn({ email: mail("whatever"), password: PW }, meta);
    expect(!other.ok && other.retryAfter).toBeFalsy();
  });

  /* ── A3 재설정 ───────────────────────────────────────────────────── */

  it("없는 이메일은 보낼 메일이 없다 — 호출한 쪽은 같은 문구를 보여준다", async () => {
    const { requestPasswordReset } = await import("@/lib/auth/reset");
    expect(await requestPasswordReset({ email: mail("ghost") }, meta)).toBeNull();
  });

  it("재설정 — 1회용 · 성공하면 기존 세션 전부 끊김 · 새 비밀번호로만 로그인", async () => {
    const { token: oldToken } = await newOwner("reset");
    const { requestPasswordReset, resetPassword, RESET_LINK_INVALID } = await import("@/lib/auth/reset");
    const { logIn, LOGIN_WRONG_PASSWORD } = await import("@/lib/auth/log-in");
    const { resolveSession } = await import("@/lib/auth/session");

    const pending = await requestPasswordReset({ email: mail("reset").toUpperCase() }, meta);
    expect(pending?.to).toBe(mail("reset"));

    const NEW = "brand-new-password-2";
    expect(await resetPassword({ token: pending!.token, password: NEW }, meta)).toEqual({ ok: true });
    expect(await resolveSession(oldToken), "재설정 후에도 옛 세션이 살아 있습니다").toBeNull();
    expect(await logIn({ email: mail("reset"), password: PW }, meta)).toMatchObject({ ok: false, error: LOGIN_WRONG_PASSWORD });
    expect((await logIn({ email: mail("reset"), password: NEW }, meta)).ok).toBe(true);

    expect(await resetPassword({ token: pending!.token, password: "another-password-3" }, meta),
      "같은 링크를 두 번 쓸 수 있습니다").toEqual({ ok: false, error: RESET_LINK_INVALID });
  });

  it("재설정 — 새 링크를 받으면 옛 링크는 죽고, 30분 지난 링크도 거부", async () => {
    await newOwner("reset2");
    const { requestPasswordReset, resetPassword, RESET_LINK_INVALID } = await import("@/lib/auth/reset");
    const first = await requestPasswordReset({ email: mail("reset2") }, meta);
    const second = await requestPasswordReset({ email: mail("reset2") }, meta);
    expect(await resetPassword({ token: first!.token, password: "whatever-pass-1" }, meta))
      .toEqual({ ok: false, error: RESET_LINK_INVALID });

    const { hashToken } = await import("@/lib/auth/token");
    await owner`UPDATE password_reset SET expires_at = now() - interval '1 second' WHERE token_hash = ${hashToken(second!.token)}`;
    expect(await resetPassword({ token: second!.token, password: "whatever-pass-1" }, meta))
      .toEqual({ ok: false, error: RESET_LINK_INVALID });
  });

  /* ── ★ 합격선 ────────────────────────────────────────────────────── */

  it("★ 실제로 가입·로그인한 두 부스는 서로를 못 본다", async () => {
    const A = await newOwner("iso-a");
    const B = await newOwner("iso-b");
    const { boothContext } = await import("@/lib/auth/current");
    const { withBooth } = await import("@/lib/db/tx");
    const count = async (ctx: ReturnType<typeof boothContext>, q: ReturnType<typeof sql>) => {
      const [row] = (await withBooth(ctx, (tx) => tx.execute(q))) as unknown as { c: number }[];
      return row?.c ?? -1;
    };

    // B 부스에 메뉴 하나 — B 자신의 컨텍스트로
    await withBooth(boothContext(B.s), (tx) => tx.execute(sql`
      INSERT INTO menu_item (booth_id, name, price) VALUES (${B.s.boothId}, '떡볶이', 3000)`));

    const ctxA = boothContext(A.s);
    // 양성 대조: A 는 자기 부스·계정·세션을 본다
    expect(await count(ctxA, sql`SELECT count(*)::int AS c FROM booth`)).toBe(1);
    expect(await count(ctxA, sql`SELECT count(*)::int AS c FROM account`)).toBe(1);
    // 남의 것은 0
    expect(await count(ctxA, sql`SELECT count(*)::int AS c FROM booth WHERE id = ${B.s.boothId}`), "B 부스가 보입니다").toBe(0);
    expect(await count(ctxA, sql`SELECT count(*)::int AS c FROM account WHERE booth_id = ${B.s.boothId}`), "B 계정이 보입니다").toBe(0);
    expect(await count(ctxA, sql`SELECT count(*)::int AS c FROM session WHERE booth_id = ${B.s.boothId}`), "B 세션이 보입니다").toBe(0);
    expect(await count(ctxA, sql`SELECT count(*)::int AS c FROM menu_item`), "B 메뉴가 보입니다").toBe(0);
    // B 는 자기 메뉴를 본다 (양성 대조)
    expect(await count(boothContext(B.s), sql`SELECT count(*)::int AS c FROM menu_item`)).toBe(1);
  });
});
