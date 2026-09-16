/**
 * 부스 소속 — 실 DB (drizzle/0018 · lib/auth/sign-up.ts · lib/admin/data.ts unlistedSchools)
 *
 * 가입은 ① requestSignUpCode(폼 → 가입 대기 행) ② confirmSignUp(코드 → 부스 생성) 두 단계다 (D-092).
 * 앱이 쓰는 두 함수를 그대로 불러 대기 행·부스의 저장값을 보고, 메일은 보내지 않는다(코드는 반환값). 막아야 할 것(가입 뒤 변경 · 모순된 값)이
 * DB 에서도 막히는지 앱 역할(boothbell_app)의 행위자 문맥으로 시도한다.
 * 테스트 데이터: 이메일 `*@example.invalid` · 부스는 끝나면 지운다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_가입_학교_선택!/02_설계.md §5
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasOwnerDatabase, loadEnvLocal } from "./helpers/env";
import { seedLiveAdmin, type LiveAdmin } from "./helpers/admin-session";

loadEnvLocal();
const HAS_DB = hasOwnerDatabase() && !!process.env.SESSION_SECRET;

describe.skipIf(!HAS_DB)("부스 소속 — 실 DB", { timeout: 60_000 }, () => {
  const run = randomUUID().slice(0, 8);
  const meta = { ip: `test-aff-${run}`, userAgent: "vitest" };
  const mail = (who: string) => `aff-${run}-${who}@example.invalid`;
  const PW = "correct-horse-1";
  const created: string[] = [];
  let owner: postgres.Sql;
  let admin: LiveAdmin;

  type BoothRow = {
    id: string; event_kind: string | null; school_code: string | null; school_name: string | null;
    school_kind: string | null; department: string | null; event_name: string | null;
  };

  beforeAll(async () => {
    owner = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
    admin = await seedLiveAdmin(owner, "소속 검증");
  });

  afterAll(async () => {
    if (!owner) return;
    if (created.length) await owner`DELETE FROM booth WHERE id IN ${owner(created)}`;
    await owner`DELETE FROM signup_challenge WHERE email LIKE ${`aff-${run}-%`}`;
    await admin?.cleanup();
    await owner.end({ timeout: 5 });
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  async function signUpAs(who: string, affiliation: Record<string, string>, beforeConfirm?: (email: string) => Promise<void>) {
    const { requestSignUpCode, confirmSignUp } = await import("@/lib/auth/sign-up");
    const { resolveSession } = await import("@/lib/auth/session");
    const req = await requestSignUpCode({ email: mail(who), password: PW, boothName: `소속 ${who}`, ...affiliation }, meta);
    if (!req.ok) return { r: req, row: null, session: null };
    await beforeConfirm?.(mail(who));
    const r = await confirmSignUp(req.challengeToken, req.mail.code, meta);
    if (!r.ok) return { r, row: null, session: null };
    const s = await resolveSession(r.token);
    created.push(s!.boothId);
    const [row] = await owner<BoothRow[]>`
      SELECT id, event_kind, school_code, school_name, school_kind, department, event_name FROM booth WHERE id = ${s!.boothId}`;
    return { r, row: row!, session: s! };
  }

  const rejectsWith = async (promise: Promise<unknown>, pattern: RegExp) => {
    const error = await promise.then(() => null, (e: unknown) => e as { message?: string; cause?: { message?: string } });
    expect(error, "거부되어야 합니다").not.toBeNull();
    expect(`${error?.cause?.message ?? ""} ${error?.message ?? ""}`).toMatch(pattern);
  };

  it("목록 학교로 가입 — 코드로 이름·구분을 채우고, 보낸 이름은 쓰지 않는다", async () => {
    const { SCHOOLS } = await import("@/lib/schools/catalog");
    const snu = SCHOOLS.find((s) => s.name === "서울대학교")!;
    const { r, row } = await signUpAs("listed", { eventKind: "school", schoolCode: snu.code, schoolName: "가짜대학교", department: "컴퓨터공학부" });
    expect(r.ok).toBe(true);
    expect(row).toMatchObject({ event_kind: "school", school_code: snu.code, school_name: "서울대학교", school_kind: "univ", department: "컴퓨터공학부", event_name: null });
  });

  it("코드를 맞히기 전에는 부스가 없고, 소속은 가입 대기 행에 검증된 값으로 있다", async () => {
    const { SCHOOLS } = await import("@/lib/schools/catalog");
    const snu = SCHOOLS.find((s) => s.name === "서울대학교")!;
    let pending: BoothRow | undefined;
    const { row } = await signUpAs("pending", { eventKind: "school", schoolCode: snu.code, schoolName: "가짜", department: "밴드" }, async (email) => {
      [pending] = await owner<BoothRow[]>`
        SELECT id, event_kind, school_code, school_name, school_kind, department, event_name FROM signup_challenge WHERE email = ${email}`;
      const [n] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM account WHERE email = ${email}`;
      expect(n?.n, "코드 확인 전에 계정이 생겼습니다").toBe(0);
    });
    expect(pending).toMatchObject({ event_kind: "school", school_code: snu.code, school_name: "서울대학교", school_kind: "univ", department: "밴드" });
    expect(row).toMatchObject({ event_kind: "school", school_code: snu.code, school_name: "서울대학교", department: "밴드" });
  });

  it("대기 중에 학교가 목록에서 빠지면 직접 입력처럼 이름만 남긴다 · 0018 이전 대기 행은 소속 없이 만든다", async () => {
    const gone = await signUpAs("gone", { eventKind: "school", schoolCode: "U0000069" }, async (email) => {
      // 목록에 없는 코드로 바꿔 "배포로 목록에서 빠짐" 을 흉내 낸다 (소유자 연결 · 모양은 CHECK 를 지킨다)
      await owner`UPDATE signup_challenge SET school_code = 'U9999999' WHERE email = ${email}`;
    });
    expect(gone.r.ok).toBe(true);
    expect(gone.row).toMatchObject({ event_kind: "school", school_code: null, school_kind: null, school_name: "고려대학교" });

    const legacy = await signUpAs("legacy", { eventKind: "other", eventName: "옛 요청" }, async (email) => {
      await owner`UPDATE signup_challenge SET event_kind = NULL, event_name = NULL WHERE email = ${email}`;
    });
    expect(legacy.r.ok).toBe(true);
    expect(legacy.row).toMatchObject({ event_kind: null, school_name: null, event_name: null });
  });

  it("직접 입력으로 가입 — 코드 없이 친 이름 그대로", async () => {
    const { r, row } = await signUpAs("manual", { eventKind: "school", schoolName: `부스벨 대학교 ${run}` });
    expect(r.ok).toBe(true);
    expect(row).toMatchObject({ event_kind: "school", school_code: null, school_name: `부스벨 대학교 ${run}`, school_kind: null, department: null });
  });

  it("그 밖의 행사로 가입 — 학교 값은 버리고 행사 이름만", async () => {
    const { r, row } = await signUpAs("other", { eventKind: "other", eventName: "망원 플리마켓", schoolName: "무시", department: "무시" });
    expect(r.ok).toBe(true);
    expect(row).toMatchObject({ event_kind: "other", school_code: null, school_name: null, department: null, event_name: "망원 플리마켓" });
  });

  it("조작된 학교 코드·소속 없음은 코드 요청 단계에서 거부되고 대기 행·계정이 남지 않는다", async () => {
    const tampered = await signUpAs("tampered", { eventKind: "school", schoolCode: "U0000000" });
    expect(tampered.r).toMatchObject({ ok: false, field: "schoolCode" });
    const missing = await signUpAs("missing", {});
    expect(missing.r).toMatchObject({ ok: false, field: "eventKind" });
    const [c] = await owner<{ n: number }[]>`
      SELECT (SELECT count(*) FROM account WHERE email IN (${mail("tampered")}, ${mail("missing")}))
           + (SELECT count(*) FROM signup_challenge WHERE email IN (${mail("tampered")}, ${mail("missing")})) AS n`;
    expect(Number(c?.n)).toBe(0);
  });

  it("가입 뒤에는 부스 계정이 소속을 바꿀 수 없다 · 다른 칸 수정은 그대로 된다 (결정 D4)", async () => {
    const { session } = await signUpAs("fixed", { eventKind: "school", schoolName: `고정 대학교 ${run}` });
    const { withBooth } = await import("@/lib/db/tx");
    const ctx = { type: "account", boothId: session!.boothId, accountId: session!.accountId, role: "owner" } as const;
    for (const change of [
      sql`UPDATE booth SET school_name = '바꾼 대학교' WHERE id = ${session!.boothId}`,
      sql`UPDATE booth SET department = '바꾼 학과' WHERE id = ${session!.boothId}`,
      sql`UPDATE booth SET event_kind = 'other', school_name = NULL WHERE id = ${session!.boothId}`,
    ]) {
      await rejectsWith(withBooth(ctx, (tx) => tx.execute(change)), /booth affiliation is fixed at sign-up/);
    }
    await withBooth(ctx, (tx) => tx.execute(sql`UPDATE booth SET name = '이름은 바뀐다' WHERE id = ${session!.boothId}`));
    const [row] = await owner<{ name: string; school_name: string }[]>`SELECT name, school_name FROM booth WHERE id = ${session!.boothId}`;
    expect(row).toEqual({ name: "이름은 바뀐다", school_name: `고정 대학교 ${run}` });
  });

  it("system 은 바꿀 수 있다 — 나중에 직접 입력 학교를 목록 코드로 잇는 작업용", async () => {
    const { session } = await signUpAs("link", { eventKind: "school", schoolName: "서울대" });
    const { withSystem } = await import("@/lib/db/tx");
    const { SCHOOLS } = await import("@/lib/schools/catalog");
    const snu = SCHOOLS.find((s) => s.name === "서울대학교")!;
    await withSystem((tx) => tx.execute(sql`
      UPDATE booth SET school_code = ${snu.code}, school_name = ${snu.name}, school_kind = 'univ' WHERE id = ${session!.boothId}`));
    const [row] = await owner<{ school_code: string }[]>`SELECT school_code FROM booth WHERE id = ${session!.boothId}`;
    expect(row?.school_code).toBe(snu.code);
  });

  it("DB CHECK — 앱 검증을 건너뛴 모순 값은 저장되지 않는다", async () => {
    const { withSystem } = await import("@/lib/db/tx");
    const insert = (cols: Record<string, string | null>) => withSystem((tx) => tx.execute(sql`
      INSERT INTO booth (name, slug, event_kind, school_code, school_name, school_kind, department, event_name)
      VALUES ('모순', ${`aff-bad-${randomUUID().slice(0, 8)}`}, ${cols.event_kind ?? null}::booth_event_kind, ${cols.school_code ?? null},
              ${cols.school_name ?? null}, ${cols.school_kind ?? null}, ${cols.department ?? null}, ${cols.event_name ?? null})`));
    await rejectsWith(insert({ event_kind: "school" }), /booth_school_name_required/);
    await rejectsWith(insert({ event_kind: "other", school_name: "x" }), /booth_school_fields_only_for_school/);
    await rejectsWith(insert({ event_kind: "school", school_name: "x", event_name: "y" }), /booth_event_name_only_for_other/);
    await rejectsWith(insert({ event_kind: "school", school_name: "x", school_code: "U0000001" }), /booth_school_code_kind_pair/);
    await rejectsWith(insert({ event_kind: "school", school_name: "x", school_code: "X1", school_kind: "univ" }), /booth_school_code_format/);
    await rejectsWith(insert({ event_kind: "school", school_name: "x", school_code: "U0000001", school_kind: "high" }), /booth_school_kind_values/);
    await rejectsWith(insert({ event_kind: "school", school_name: "" }), /booth_affiliation_lengths/);
    await rejectsWith(insert({ event_kind: "school", school_name: "x", department: "가".repeat(41) }), /booth_affiliation_lengths/);
    // 가입 대기 행도 같은 규칙 (코드 확인 때 그대로 booth 로 옮겨지므로)
    const pend = (cols: Record<string, string | null>) => withSystem((tx) => tx.execute(sql`
      INSERT INTO signup_challenge (email, password_hash, booth_name, challenge_hash, code_hash, expires_at, event_kind, school_code, school_name, school_kind)
      VALUES (${`aff-${run}-chk@example.invalid`}, 'h', 'b', ${`aff-chk-${randomUUID()}`}, 'c', now() + interval '10 minutes',
              ${cols.event_kind ?? null}::booth_event_kind, ${cols.school_code ?? null}, ${cols.school_name ?? null}, ${cols.school_kind ?? null})`));
    await rejectsWith(pend({ event_kind: "school" }), /signup_challenge_school_name_required/);
    await rejectsWith(pend({ event_kind: "other", school_name: "x" }), /signup_challenge_school_fields_only_for_school/);
    await rejectsWith(pend({ event_kind: "school", school_name: "x", school_code: "U0000001" }), /signup_challenge_school_code_kind_pair/);
  });

  it("관리자 「목록에 없는 학교」 — 공백만 다른 입력은 한 묶음 · 목록 학교·다른 행사는 빠진다", async () => {
    const name = `묶음검증대학교${run}`;
    await signUpAs("group-a", { eventKind: "school", schoolName: name });
    await signUpAs("group-b", { eventKind: "school", schoolName: `묶음검증 대학교 ${run}` });
    const { withSuperadmin } = await import("@/lib/db/tx");
    const { unlistedSchools } = await import("@/lib/admin/data");
    const groups = await withSuperadmin(admin.ctx, (tx) => unlistedSchools(tx));
    const mine = groups.find((g) => g.names.includes(name));
    expect(mine?.boothCount).toBe(2);
    expect(mine?.names).toHaveLength(2);
    // 이 테스트가 만든 목록 학교(서울대학교 코드) · 그 밖의 행사 부스는 어떤 묶음에도 없다
    const boothIds = groups.flatMap((g) => g.booths.map((b) => b.id));
    const [listed] = await owner<{ id: string }[]>`SELECT id FROM booth WHERE id IN ${owner(created)} AND school_code IS NOT NULL LIMIT 1`;
    const [other] = await owner<{ id: string }[]>`SELECT id FROM booth WHERE id IN ${owner(created)} AND event_kind = 'other' LIMIT 1`;
    expect(boothIds).not.toContain(listed!.id);
    expect(boothIds).not.toContain(other!.id);
    // "서울대" 로 직접 입력했다가 system 이 목록 코드로 이은 부스도 빠진다 (이 테스트가 만든 부스만 본다 — 공유 DB 의 다른 행에 기대지 않는다)
    const [linked] = await owner<{ id: string }[]>`SELECT id FROM booth WHERE id IN ${owner(created)} AND school_name = '서울대학교' AND school_code IS NOT NULL AND department IS NULL LIMIT 1`;
    expect(boothIds).not.toContain(linked!.id);
    // 직접 입력 묶음에는 지금 목록의 후보가 붙는다 — 약칭·오타 문제인지 판단용 (이름에 학교가 없으면 빈 목록)
    expect(Array.isArray(mine?.candidates)).toBe(true);
  });
});
