/**
 * 가입 이메일 6자리 코드 — 실 DB (2026-09-16 · D-092).
 *
 * 여기서 확인하는 것
 *   · 코드를 맞혀야만 부스·계정이 생긴다 · 1회용 · 만료 · 5번 틀리면 폐기
 *   · 재발송 — 60초 간격 · 최대 5통 · 이전 코드 무효 · 시도 수는 초기화하지 않는다
 *   · 남이 같은 이메일로 요청해도 내 요청은 살아 있다 · 한 주소 같은 IP 1시간 5건 · 전체 15건
 *   · 예전 방식의 인증 안 된 owner 부스는 재가입이 대체한다 — 운영·결제 흔적·팀원이 있으면 대체하지 않는다
 *   · 원문 코드·토큰은 DB·감사 로그에 없다 · 부스 문맥에서는 가입 대기가 0행이다
 *
 * ★ 메일은 한 통도 보내지 않는다. 코드는 반환값으로 받는다.
 * 앱 연결(DATABASE_URL = boothbell_app)로 부른다 — 권한·정책이 실제로 허용하는지까지 본다.
 * 준비·조작(만료 시각 당기기 등)만 소유자 연결(DIRECT_URL)로 한다.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasOwnerDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();
const HAS_DB = hasOwnerDatabase() && !!process.env.SESSION_SECRET;

describe.skipIf(!HAS_DB)("가입 이메일 코드 — 실 DB, 발송 없음", { timeout: 60_000 }, () => {
  const RUN = randomUUID().slice(0, 8);
  const mail = (who: string) => `su-${RUN}-${who}@example.invalid`;
  const PW = "signup-code-pass-1";
  let owner: ReturnType<typeof postgres>;
  let su: typeof import("@/lib/auth/sign-up");
  const booths = new Set<string>();
  // IP 제한(1시간 40건)에 걸리지 않게 테스트마다 다른 IP
  const meta = () => ({ ip: `test-su-${randomUUID()}`, userAgent: "vitest" });

  beforeAll(async () => {
    owner = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
    su = await import("@/lib/auth/sign-up");
  });
  afterAll(async () => {
    if (!owner) return;
    const accountBooths = await owner<{ booth_id: string }[]>`SELECT booth_id FROM account WHERE email LIKE ${`su-${RUN}-%`}`;
    for (const id of [...booths, ...accountBooths.map((r) => r.booth_id)]) await owner`DELETE FROM booth WHERE id = ${id}`;
    await owner`DELETE FROM signup_challenge WHERE email LIKE ${`su-${RUN}-%`}`;
    await owner.end();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  async function request(who: string, boothName = `가입 ${who}`) {
    const r = await su.requestSignUpCode({ eventKind: "other", email: mail(who), password: PW, boothName }, meta());
    if (!r.ok) throw new Error(`코드 요청 실패: ${r.error}`);
    return r;
  }
  const wrongCode = (code: string) => (code === "000000" ? "111111" : "000000");
  const accountCount = async (email: string) =>
    (await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM account WHERE email = ${email}`)[0]!.n;

  it("코드를 맞히면 인증 완료 owner 가 생기고, 같은 코드는 두 번 쓸 수 없다", async () => {
    const req = await request("ok");
    expect(await accountCount(mail("ok"))).toBe(0);
    const done = await su.confirmSignUp(req.challengeToken, req.mail.code, meta());
    expect(done.ok).toBe(true);
    const [acc] = await owner<{ role: string; email_verified: boolean; booth_id: string }[]>`
      SELECT role, email_verified, booth_id FROM account WHERE email = ${mail("ok")}`;
    expect(acc).toMatchObject({ role: "owner", email_verified: true });
    booths.add(acc!.booth_id);
    expect(await su.confirmSignUp(req.challengeToken, req.mail.code, meta())).toMatchObject({ ok: false, restart: true });
  });

  it("틀리면 남은 횟수를 알려주고, 5번 틀리면 요청이 폐기되어 맞는 코드도 거부한다", async () => {
    const req = await request("wrong");
    const bad = wrongCode(req.mail.code);
    for (let i = 1; i <= 4; i++) {
      const r = await su.confirmSignUp(req.challengeToken, bad, meta());
      expect(r).toMatchObject({ ok: false });
      expect(!r.ok && r.error).toContain(`남은 횟수 ${5 - i}번`);
      expect(!r.ok && r.restart).toBeFalsy();
    }
    expect(await su.confirmSignUp(req.challengeToken, bad, meta())).toMatchObject({ ok: false, restart: true });
    expect(await su.confirmSignUp(req.challengeToken, req.mail.code, meta())).toMatchObject({ ok: false, restart: true });
    expect(await accountCount(mail("wrong"))).toBe(0);
  });

  it("모양이 틀린 코드는 시도 수를 쓰지 않는다 · 모르는 토큰은 처음부터", async () => {
    const req = await request("shape");
    expect(await su.confirmSignUp(req.challengeToken, "12ab", meta())).toMatchObject({ ok: false });
    const [row] = await owner<{ attempts: number }[]>`SELECT attempts FROM signup_challenge WHERE email = ${mail("shape")}`;
    expect(row?.attempts).toBe(0);
    expect(await su.confirmSignUp(undefined, req.mail.code, meta())).toMatchObject({ ok: false, restart: true });
    expect(await su.confirmSignUp("x".repeat(43), req.mail.code, meta())).toMatchObject({ ok: false, restart: true });
  });

  it("만료된 코드는 거부한다", async () => {
    const req = await request("expired");
    await owner`UPDATE signup_challenge SET expires_at = now() - interval '1 second' WHERE email = ${mail("expired")}`;
    expect(await su.confirmSignUp(req.challengeToken, req.mail.code, meta())).toMatchObject({ ok: false, restart: true });
    expect(await accountCount(mail("expired"))).toBe(0);
  });

  it("재발송 — 60초 안에는 안 보내고, 지나면 새 코드 · 이전 코드 무효 · 시도 수 유지 · 최대 5통", async () => {
    const req = await request("resend");
    expect(await su.resendSignUpCode(req.challengeToken, meta()), "60초 안에 재발송되었습니다").toBeNull();
    await su.confirmSignUp(req.challengeToken, wrongCode(req.mail.code), meta()); // 시도 1
    await owner`UPDATE signup_challenge SET last_sent_at = now() - interval '2 minutes' WHERE email = ${mail("resend")}`;
    const again = await su.resendSignUpCode(req.challengeToken, meta());
    expect(again?.to).toBe(mail("resend"));
    const [row] = await owner<{ attempts: number; sent_count: number }[]>`SELECT attempts, sent_count FROM signup_challenge WHERE email = ${mail("resend")}`;
    expect(row).toMatchObject({ attempts: 1, sent_count: 2 });
    if (again!.code !== req.mail.code) {
      expect(await su.confirmSignUp(req.challengeToken, req.mail.code, meta())).toMatchObject({ ok: false });
    }
    for (let i = 3; i <= 5; i++) {
      await owner`UPDATE signup_challenge SET last_sent_at = now() - interval '2 minutes' WHERE email = ${mail("resend")}`;
      expect(await su.resendSignUpCode(req.challengeToken, meta())).not.toBeNull();
    }
    await owner`UPDATE signup_challenge SET last_sent_at = now() - interval '2 minutes' WHERE email = ${mail("resend")}`;
    expect(await su.resendSignUpCode(req.challengeToken, meta()), "6통째가 나갔습니다").toBeNull();
  });

  it("남이 같은 이메일로 요청해도 먼저 받은 코드는 살아 있다", async () => {
    const mine = await request("victim");
    await request("victim"); // 다른 IP 의 요청
    const done = await su.confirmSignUp(mine.challengeToken, mine.mail.code, meta());
    expect(done.ok).toBe(true);
  });

  it("한 주소 — 같은 IP 에서 1시간 5건 · 모든 IP 합쳐 15건까지", async () => {
    const same = meta();
    const ask = (m: ReturnType<typeof meta>) => su.requestSignUpCode({ eventKind: "other", email: mail("cap"), password: PW, boothName: "x" }, m);
    for (let i = 0; i < 5; i++) expect((await ask(same)).ok).toBe(true);
    expect(await ask(same)).toEqual({ ok: false, error: su.SIGNUP_TOO_MANY });
    for (let i = 0; i < 10; i++) expect((await ask(meta())).ok).toBe(true);
    expect(await ask(meta()), "IP 를 바꿔도 15건을 넘었습니다").toEqual({ ok: false, error: su.SIGNUP_TOO_MANY });
  });

  it("재발송도 IP 제한에 들어가고 감사 기록을 남긴다", async () => {
    const m = meta();
    const r = await su.requestSignUpCode({ eventKind: "other", email: mail("resend-audit"), password: PW, boothName: "x" }, m);
    if (!r.ok) throw new Error(r.error);
    await owner`UPDATE signup_challenge SET last_sent_at = now() - interval '2 minutes' WHERE email = ${mail("resend-audit")}`;
    expect(await su.resendSignUpCode(r.challengeToken, m)).not.toBeNull();
    const [row] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE ip = ${m.ip} AND action = 'auth.signup_code_resent'`;
    expect(row?.n).toBe(1);
  });

  it("같은 코드를 동시에 두 번 보내도 부스는 하나만 생긴다", async () => {
    const req = await request("race");
    const results = await Promise.all([
      su.confirmSignUp(req.challengeToken, req.mail.code, meta()),
      su.confirmSignUp(req.challengeToken, req.mail.code, meta()),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await accountCount(mail("race"))).toBe(1);
  });

  it("원문 코드·토큰·이메일은 DB 대기 행과 감사 로그에 남지 않는다", async () => {
    const m = meta();
    const r = await su.requestSignUpCode({ eventKind: "other", email: mail("secret"), password: PW, boothName: "비밀" }, m);
    if (!r.ok) throw new Error(r.error);
    const rows = await owner`SELECT * FROM signup_challenge WHERE email = ${mail("secret")}`;
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(r.challengeToken);
    expect(dump).not.toContain(`"${r.mail.code}"`);
    expect(dump).not.toContain(PW);
    const logs = JSON.stringify(await owner`SELECT * FROM audit_log WHERE ip = ${m.ip}`);
    expect(logs).toContain("auth.signup_code_requested");
    expect(logs).not.toContain(r.challengeToken);
    expect(logs).not.toContain(mail("secret"));
  });

  it("부스 문맥에서는 가입 대기가 보이지 않는다 (system 전용)", async () => {
    const req = await request("rls");
    const done = await su.confirmSignUp(req.challengeToken, req.mail.code, meta());
    if (!done.ok) throw new Error(done.error);
    const { resolveSession } = await import("@/lib/auth/session");
    const { boothContext } = await import("@/lib/auth/current");
    const { withBooth } = await import("@/lib/db/tx");
    const s = await resolveSession(done.token);
    booths.add(s!.boothId);
    await request("rls-other");
    const rows = (await withBooth(boothContext(s!), (tx) => tx.execute(sql`SELECT count(*)::int AS c FROM signup_challenge`))) as unknown as { c: number }[];
    expect(rows[0]?.c).toBe(0);
    // 대체 판단 함수도 system 문맥이 아니면 거부한다
    await expect(withBooth(boothContext(s!), (tx) => tx.execute(sql`SELECT signup_booth_replaceable(${s!.boothId})`))).rejects.toThrow();
  });

  /* ── 예전 방식의 인증 안 된 계정 ─────────────────────────────── */

  async function legacyBooth(who: string) {
    const boothId = randomUUID();
    await owner`INSERT INTO booth (id, name, slug) VALUES (${boothId}, ${`예전 ${who}`}, ${`su-${boothId}`})`;
    await owner`INSERT INTO account (booth_id, email, password_hash, role, name) VALUES (${boothId}, ${mail(who)}, 'old-hash', 'owner', 'old')`;
    await owner`INSERT INTO menu_item (booth_id, name, price) VALUES (${boothId}, '예전 메뉴', 1000)`;
    booths.add(boothId);
    return boothId;
  }

  it("인증 안 된 예전 owner 부스는 같은 이메일로 코드를 맞히면 통째로 대체된다", async () => {
    const oldBooth = await legacyBooth("legacy");
    const req = await request("legacy", "새 부스");
    const done = await su.confirmSignUp(req.challengeToken, req.mail.code, meta());
    expect(done.ok).toBe(true);
    const [gone] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM booth WHERE id = ${oldBooth}`;
    expect(gone?.n, "예전 부스가 남아 있습니다").toBe(0);
    const [menus] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM menu_item WHERE booth_id = ${oldBooth}`;
    expect(menus?.n).toBe(0);
    const [acc] = await owner<{ email_verified: boolean; booth_name: string; password_hash: string; booth_id: string }[]>`
      SELECT a.email_verified, b.name AS booth_name, a.password_hash, a.booth_id FROM account a JOIN booth b ON b.id = a.booth_id WHERE a.email = ${mail("legacy")}`;
    booths.add(acc!.booth_id);
    expect(acc).toMatchObject({ email_verified: true, booth_name: "새 부스" });
    expect(acc!.password_hash).not.toBe("old-hash");
    const [audit] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE action = 'auth.signup_replaced_unverified' AND booth_id = ${oldBooth}`;
    expect(audit?.n).toBe(1);
  });

  it("코드를 맞히기 전에는 예전 부스를 건드리지 않는다", async () => {
    const oldBooth = await legacyBooth("legacy-pending");
    await request("legacy-pending");
    const [row] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM booth WHERE id = ${oldBooth}`;
    expect(row?.n).toBe(1);
  });

  it.each([
    ["이용권 기록", (b: string) => owner`INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider) VALUES (${b}, 'test', 'expired', now() - interval '2 days', now() - interval '1 day', 'manual')`],
    ["팀원", (b: string) => owner`INSERT INTO account (booth_id, email, password_hash, role, name) VALUES (${b}, ${`su-${RUN}-staff-${b}@example.invalid`}, 'h', 'staff', 's')`],
    ["영업일", (b: string) => owner`INSERT INTO business_day (booth_id, service_date) VALUES (${b}, '2025-01-01')`],
    ["정지 상태", (b: string) => owner`UPDATE booth SET status = 'suspended' WHERE id = ${b}`],
    ["업로드한 QR 이미지", (b: string) => owner`UPDATE booth SET qr_image_url = 'https://example.invalid/qr.png' WHERE id = ${b}`],
    ["업로드한 메뉴 이미지", (b: string) => owner`UPDATE menu_item SET image_url = 'https://example.invalid/m.png' WHERE booth_id = ${b}`],
  ])("%s 이 있는 인증 안 된 부스는 대체하지 않는다 — 이미 가입된 이메일", async (_label, add) => {
    const who = `keep-${randomUUID().slice(0, 6)}`;
    const oldBooth = await legacyBooth(who);
    await add(oldBooth);
    const r = await su.requestSignUpCode({ eventKind: "other", email: mail(who), password: PW, boothName: "x" }, meta());
    expect(r).toEqual({ ok: false, error: su.SIGNUP_EMAIL_TAKEN, field: "email" });
    const [row] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM booth WHERE id = ${oldBooth}`;
    expect(row?.n).toBe(1);
  });

  it("요청 뒤 코드 확인 전에 결제 기록이 생기면 확인 단계에서도 대체하지 않는다", async () => {
    const oldBooth = await legacyBooth("late");
    const req = await request("late");
    await owner`INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider) VALUES (${oldBooth}, 'test', 'active', now(), now() + interval '1 day', 'manual')`;
    expect(await su.confirmSignUp(req.challengeToken, req.mail.code, meta())).toEqual({ ok: false, error: su.SIGNUP_EMAIL_TAKEN, restart: true });
    const [row] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM booth WHERE id = ${oldBooth}`;
    expect(row?.n).toBe(1);
  });

  it("인증된 계정의 이메일은 코드 요청부터 거부한다", async () => {
    const req = await request("verified");
    const done = await su.confirmSignUp(req.challengeToken, req.mail.code, meta());
    expect(done.ok).toBe(true);
    const r = await su.requestSignUpCode({ eventKind: "other", email: mail("verified"), password: PW, boothName: "x" }, meta());
    expect(r).toEqual({ ok: false, error: su.SIGNUP_EMAIL_TAKEN, field: "email" });
  });
});
