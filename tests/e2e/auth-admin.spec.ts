/**
 * 인증 경계 — 미인증·만료·미인증 이메일(E2E-08) · 부스 가입(이메일 코드) · 부스 로그인/로그아웃 · 슈퍼어드민 로그인(비밀번호+이메일 코드)과 세션 폐기.
 * 05_수용_시나리오.md §1 E2E-08 · §2 ADM-04 · ADM-07 (UI 수준)
 *
 * TOTP 는 시드한 비밀로 계산한다. 같은 30초 구간 코드는 한 번만 받으므로(재사용 거부)
 * 관리자 로그인 성공은 이 파일에서 한 번만 한다.
 */
import { expect, test } from "@playwright/test";
import { ACTIONS, adminAs, callAction, signInAs } from "./fixtures/actors";
import {
  boothFingerprint,
  closeDb,
  db,
  e2eEmail,
  PASSWORD,
  plantAdminEmailCode,
  plantSignupCode,
  seedAdmin,
  seedAdminSession,
  seedBooth,
  seedExpiredSession,
  seedRecoveryCode,
  type SeedAdmin,
  type SeedBooth,
} from "./fixtures/db";

test.afterAll(closeDb);

let booth: SeedBooth;
test.beforeAll(async () => {
  booth = await seedBooth({
    key: "AUTH",
    payment: true,
    staff: true,
    unverifiedStaff: true,
    menu: [{ name: "E2E 떡볶이", price: 4000 }],
  });
});

test.describe("E2E-08 미인증 · 만료 · 이메일 미인증", () => {
  test("쿠키 없이 /app · /admin 에 들어오면 각 로그인 화면으로 간다", async ({ page }) => {
    for (const path of ["/app", "/app/settings", "/app/menu", "/app/report/export?from=2026-01-01&to=2026-01-01"]) {
      await page.goto(path);
      await page.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("next") === path.split("?")[0]);
      await expect(page.getByRole("button", { name: "로그인" })).toBeVisible();
    }
    for (const path of ["/admin", "/admin/events", "/admin/security", "/admin/audit", `/admin/booth/${booth.id}`]) {
      await page.goto(path);
      await page.waitForURL(/\/admin\/login$/);
      // 1단계 화면 — 비밀번호를 확인한 뒤에야 코드를 보낸다 (2026-09-16 · D-091)
      await expect(page.getByRole("button", { name: "인증 코드 받기" })).toBeVisible();
    }
  });

  test("만료된 세션 쿠키는 로그인 화면으로 · 그 쿠키로 부른 Action 은 아무것도 바꾸지 않는다", async ({
    context,
    page,
  }) => {
    const token = await seedExpiredSession(booth.id, booth.owner.id);
    await signInAs(context, token);
    await page.goto("/app/menu");
    await page.waitForURL(/\/login$/);
    const before = await boothFingerprint(booth.id);
    const reply = await callAction(context.request, "/app/menu", ACTIONS.toggleSoldOut, [booth.menu[0]!.id, true]);
    expect(reply.redirect).toMatch(/^\/login/);
    expect(await boothFingerprint(booth.id)).toBe(before);
  });

  // 2026-09-16 D-092 — 가입이 이메일 코드로 바뀌어 /verify 화면이 없다. 예전 방식의 미인증 계정이
  // 살아 있는 세션을 들고 와도 로그인 화면으로 보내고, 로그인은 세션을 만들지 않는다.
  test("이메일 미인증 계정은 로그인으로 보내지고 운영 Action 이 막힌다 · 다시 로그인해도 세션이 없다", async ({
    context,
    page,
  }) => {
    await signInAs(context, booth.unverified!.sessionToken);
    for (const path of ["/app", "/app/menu", "/app/close"]) {
      await page.goto(path);
      await page.waitForURL(/\/login$/);
    }
    const before = await boothFingerprint(booth.id);
    const reply = await callAction(context.request, "/app/menu", ACTIONS.saveMenu, [
      { name: "E2E 미인증", price: 1000 },
    ]);
    expect(reply.redirect).toMatch(/^\/login/);
    expect(await boothFingerprint(booth.id)).toBe(before);

    await page.goto("/verify");
    await page.waitForURL(/\/login$/);
    await context.clearCookies();
    await page.getByLabel("이메일").fill(booth.unverified!.email);
    await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(page.getByText("부스 대표에게 초대를 다시 요청해 주세요")).toBeVisible();
    expect((await context.cookies()).find((c) => c.name === "__Host-bb_session")).toBeUndefined();
  });
});

test.describe("부스 가입 — 학교 선택 (D-093) · 이메일 6자리 코드 (D-092)", () => {
  test("학교 검색·선택 → 입력 중 나가기 경고 → 코드 받기 → 틀린 코드 → 맞는 코드로 가입 완료 · 인증된 owner · 소속 저장 · 증표 쿠키 삭제", async ({
    context,
    page,
  }) => {
    const email = e2eEmail("SIGNUP", "owner");
    await page.goto("/signup");
    await expect(page.getByText("A1")).toHaveCount(0);
    // 학교를 고르기 전에는 코드를 받을 수 없다
    await page.getByRole("radio", { name: /학교 축제/ }).click();
    const school = page.getByRole("combobox", { name: "학교" });
    await school.fill("고려대");
    await page.getByRole("option", { name: /고려대학교\(세종\)/ }).click();
    await expect(page.getByText("세종 · 분교 · 대학")).toBeVisible();
    await page.getByLabel("학과·동아리 (선택)").fill("E2E 컴퓨터학과");
    await page.getByLabel("부스 이름").fill("E2E-가입 부스");
    await page.getByLabel("이메일").fill(email);
    await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);

    // 화면 안 링크를 누르면 우리 확인 창 — 계속 입력하면 값이 그대로다
    await page.getByRole("banner").getByRole("link", { name: "로그인" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("가입을 그만둘까요?")).toBeVisible();
    await dialog.getByRole("button", { name: "계속 입력하기" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByLabel("이메일")).toHaveValue(email);

    await page.getByRole("button", { name: "인증 코드 받기" }).click();
    await expect(page.getByLabel("메일로 받은 6자리 코드")).toBeVisible();
    // "이메일 다시 입력" — 입력값이 그대로 돌아온다 (React 19 는 action 뒤 비제어 폼을 비운다 → 제어 입력으로 막았다)
    await page.getByRole("button", { name: "이메일 다시 입력" }).click();
    await expect(page.getByLabel("이메일")).toHaveValue(email);
    await expect(page.getByLabel("부스 이름")).toHaveValue("E2E-가입 부스");
    await expect(page.getByLabel("비밀번호", { exact: true })).toHaveValue(PASSWORD);
    // 고른 학교·학과도 그대로다
    await expect(page.getByText("고려대학교(세종)", { exact: true })).toBeVisible();
    await expect(page.getByLabel("학과·동아리 (선택)")).toHaveValue("E2E 컴퓨터학과");
    await page.getByRole("button", { name: "인증 코드 받기" }).click();
    const codeField = page.getByLabel("메일로 받은 6자리 코드");
    await expect(codeField).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    // 코드를 맞히기 전에는 계정이 없다
    const [pending] = await db()<{ n: number }[]>`SELECT count(*)::int AS n FROM account WHERE email = ${email}`;
    expect(pending?.n).toBe(0);

    const code = "314159";
    await plantSignupCode(email, code);
    await codeField.fill("000000");
    await page.getByRole("button", { name: "가입 완료" }).click();
    await expect(page.getByText("남은 횟수 4번")).toBeVisible();

    await page.getByLabel("메일로 받은 6자리 코드").fill(code);
    await page.getByRole("button", { name: "가입 완료" }).click();
    await page.waitForURL(/\/plans\?signup=1$/);
    await expect(page.getByText("이메일 인증을 마치고 부스를 만들었습니다.")).toBeVisible();

    const [row] = await db()<
      { email_verified: boolean; role: string }[]
    >`SELECT email_verified, role FROM account WHERE email = ${email}`;
    expect(row).toMatchObject({ email_verified: true, role: "owner" });
    const [aff] = await db()<
      { event_kind: string; school_code: string; school_name: string; school_kind: string; department: string }[]
    >`
      SELECT b.event_kind, b.school_code, b.school_name, b.school_kind, b.department
      FROM booth b JOIN account a ON a.booth_id = b.id WHERE a.email = ${email}`;
    expect(aff).toMatchObject({
      event_kind: "school",
      school_code: "U0000070",
      school_name: "고려대학교(세종)",
      school_kind: "univ",
      department: "E2E 컴퓨터학과",
    });
    expect((await context.cookies()).find((c) => c.name === "bb_signup_ch")?.value || "").toBe("");
    await page.goto("/app");
    await expect(page).toHaveURL(/\/app$/);
  });
});

test.describe("부스 계정 로그인 · 로그아웃", () => {
  test("없는 이메일 · 틀린 비밀번호를 구분해 안내 · staff 로그인 뒤 owner 화면은 /app 으로 · 로그아웃하면 세션이 끊긴다", async ({
    context,
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel("이메일").fill(e2eEmail("AUTH", "nobody"));
    await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(page.getByText("가입되지 않은 이메일입니다.")).toBeVisible();
    await expect(page.getByRole("link", { name: "가입하기" })).toHaveAttribute("href", "/signup");

    await page.getByLabel("이메일").fill(booth.staff!.email);
    await page.getByLabel("비밀번호", { exact: true }).fill("e2e-wrong-password");
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(page.getByText("비밀번호가 올바르지 않습니다.")).toBeVisible();

    await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await page.waitForURL(/\/app$/);
    await expect(page.getByText(/팀원$/)).toBeVisible();
    await page.goto("/app/devices");
    await page.waitForURL(/\/app$/);

    const cookie = (await context.cookies()).find((c) => c.name === "__Host-bb_session");
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });

    await page.getByRole("button", { name: "로그아웃" }).click();
    await page.waitForURL(/\/login$/);
    // `__Host-` 쿠키가 실제로 지워진다 (Secure 없이 지우면 브라우저가 거부해 남는다)
    expect((await context.cookies()).map((c) => c.name)).not.toContain("__Host-bb_session");
    await page.goto("/app");
    await page.waitForURL(/\/login\?next=%2Fapp$/);
    // 로그아웃한 쿠키 값을 다시 넣어도 서버가 거부한다
    await signInAs(context, cookie!.value);
    await page.goto("/app");
    await page.waitForURL(/\/login$/);
    const [row] =
      await db()`SELECT count(*)::int AS n FROM audit_log WHERE booth_id = ${booth.id} AND action = 'auth.logout'`;
    expect(row?.n).toBe(1);
  });
});

test.describe("슈퍼어드민 — 비밀번호 + 이메일 코드 로그인 · 세션 폐기", () => {
  let admin: SeedAdmin;
  test.beforeAll(async () => {
    admin = await seedAdmin();
  });

  test("1단계 → 코드 화면 → 2단계 로그인 → 다른 기기 세션 폐기 · 쓴 코드 재사용 거부", async ({
    browser,
    context,
    page,
  }) => {
    test.setTimeout(90_000);
    const other = await seedAdminSession(admin.id, "e2e-other-device");

    // 비밀번호가 틀리면 코드 화면으로 넘어가지 않는다
    await page.goto("/admin/login");
    await page.getByLabel("관리자 이메일").fill(admin.email);
    await page.getByLabel("비밀번호").fill("wrong-password-e2e");
    await page.getByRole("button", { name: "인증 코드 받기" }).click();
    await expect(page.getByText("이메일, 비밀번호 또는 인증 코드를 확인해 주세요")).toBeVisible();

    // 비밀번호가 맞으면 2단계(코드 입력) 화면으로 간다
    await page.getByLabel("관리자 이메일").fill(admin.email);
    await page.getByLabel("비밀번호").fill(PASSWORD);
    await page.getByRole("button", { name: "인증 코드 받기" }).click();
    const codeField = page.getByLabel("메일로 받은 6자리 코드");
    await expect(codeField).toBeVisible();
    // 1단계만으로는 아직 세션이 없다
    expect((await context.cookies()).find((c) => c.name === "bb_admin")).toBeUndefined();

    // 메일 대신 — 서버가 저장했을 것과 같은 방식으로 아는 코드를 심는다 (fixtures/db.ts 주석)
    const code = "424242";
    await plantAdminEmailCode(admin.id, code);

    await codeField.fill("000000");
    await page.getByRole("button", { name: "보안 로그인" }).click();
    await expect(page.getByText("이메일, 비밀번호 또는 인증 코드를 확인해 주세요")).toBeVisible();

    await page.getByLabel("메일로 받은 6자리 코드").fill(code);
    await page.getByRole("button", { name: "보안 로그인" }).click();
    await page.waitForURL(/\/admin$/);
    await page.getByPlaceholder("부스명 검색").fill(booth.name);
    await page.getByRole("button", { name: "조회" }).click();
    await expect(page.getByRole("link", { name: booth.name })).toBeVisible();
    const cookie = (await context.cookies()).find((c) => c.name === "bb_admin");
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict", path: "/admin" });
    // 1단계 증표 쿠키는 로그인과 함께 지워진다
    expect((await context.cookies()).find((c) => c.name === "bb_admin_ch")?.value || "").toBe("");

    // 쓴 코드는 다른 기기에서 다시 쓰이지 않는다 (ADM-04) — 그 기기의 challenge 는 별개다
    const replay = await browser.newContext();
    const replayPage = await replay.newPage();
    await replayPage.goto("/admin/login");
    await replayPage.getByLabel("관리자 이메일").fill(admin.email);
    await replayPage.getByLabel("비밀번호").fill(PASSWORD);
    await replayPage.getByRole("button", { name: "인증 코드 받기" }).click();
    await replayPage.getByLabel("메일로 받은 6자리 코드").fill(code);
    await replayPage.getByRole("button", { name: "보안 로그인" }).click();
    await expect(replayPage.getByText("이메일, 비밀번호 또는 인증 코드를 확인해 주세요")).toBeVisible();
    await replay.close();

    // 다른 기기 세션은 살아 있다
    const otherDevice = await browser.newContext();
    await adminAs(otherDevice, other.token);
    const otherPage = await otherDevice.newPage();
    await otherPage.goto("/admin/security");
    await expect(otherPage.getByRole("heading", { name: "관리자 보안 설정" })).toBeVisible();

    // 보안 화면에서 그 세션만 로그아웃 (ADM-07)
    await page.goto("/admin/security");
    const current = page.getByRole("listitem").filter({ hasText: "현재 기기" });
    await expect(current).toHaveCount(1);
    const row = page.getByRole("listitem").filter({ hasText: "e2e-other-device" });
    await row.getByRole("button", { name: "로그아웃" }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "확인" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "e2e-other-device" })).toHaveCount(0);

    const [revoked] = await db()`SELECT revoked_at FROM admin_session WHERE id = ${other.id}`;
    expect(revoked?.revoked_at).not.toBeNull();
    await otherPage.goto("/admin/security");
    await otherPage.waitForURL(/\/admin\/login$/);
    await otherDevice.close();

    // 현재 기기는 그대로
    await page.reload();
    await expect(page.getByRole("heading", { name: "관리자 보안 설정" })).toBeVisible();
    const logins =
      await db()`SELECT action FROM audit_log WHERE target_id = ${admin.id} AND action LIKE 'admin.login%' ORDER BY created_at`;
    expect(logins.map((r) => r.action)).toEqual([
      "admin.login_failed",
      "admin.login_code_sent",
      "admin.login",
      "admin.login_code_sent",
    ]);
  });

  test("메일이 막혀도 복구 코드로 들어온다 — 그리고 기존 세션은 전부 끊긴다", async ({ browser }) => {
    const recovery = await seedRecoveryCode(admin.id);
    const live = await seedAdminSession(admin.id, "e2e-before-recovery");
    const fresh = await browser.newContext();
    const page = await fresh.newPage();
    await page.goto("/admin/login");
    await page.getByRole("button", { name: "복구 코드로 로그인" }).click();
    await page.getByLabel("관리자 이메일").fill(admin.email);
    await page.getByLabel("비밀번호").fill(PASSWORD);
    await page.getByLabel("1회용 복구 코드").fill(recovery);
    await page.getByRole("button", { name: "보안 로그인" }).click();
    // 코드 화면을 거치지 않고 곧바로 들어온다
    await page.waitForURL(/\/admin$/);
    const [revoked] = await db()`SELECT revoked_at FROM admin_session WHERE id = ${live.id}`;
    expect(revoked?.revoked_at).not.toBeNull();
    await fresh.close();
  });

  test("부스 세션으로는 관리자 Action 이 동작하지 않는다", async ({ context }) => {
    const other = await seedAdminSession(admin.id, "e2e-target-device");
    await signInAs(context, booth.owner.sessionToken);
    const reply = await callAction(context.request, "/admin/security", ACTIONS.revokeAdminSession, [other.id]);
    expect(reply.body).toContain("세션을 종료하지 못했습니다");
    const [row] = await db()`SELECT revoked_at FROM admin_session WHERE id = ${other.id}`;
    expect(row?.revoked_at).toBeNull();
  });
});
