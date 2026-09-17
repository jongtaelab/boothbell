/**
 * 부스 운영 — owner 세팅 흐름(E2E-01) · staff 허용 작업(E2E-02) · staff 금지 작업(E2E-03).
 * 05_수용_시나리오.md §1
 */
import { expect, test, type Page } from "@playwright/test";
import { ACTIONS, actionResult, callAction, signInAs } from "./fixtures/actors";
import { auditActions, boothFingerprint, closeDb, db, FAKE_ACCOUNT_NUMBER, PASSWORD, seedBooth, type SeedBooth } from "./fixtures/db";

test.afterAll(closeDb);

async function confirmDialog(page: Page) {
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "확인" }).click();
  await expect(dialog).toBeHidden();
}

test.describe("E2E-01 owner — 로그인 → 설정 → 메뉴 → 주문·호출 기기 발급 → 영업 시작", () => {
  let booth: SeedBooth;
  test.beforeAll(async () => {
    booth = await seedBooth({ key: "S", status: "setup", entitlement: "pilot" });
  });

  test("전 과정이 화면에서 성공하고 감사 기록이 남는다", async ({ page, browser }) => {
    test.setTimeout(120_000);
    // 로그인 (A2)
    await page.goto("/login");
    await page.getByLabel("이메일").fill(booth.owner.email);
    await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "로그인" }).click();
    await page.waitForURL("**/app");
    await expect(page.getByRole("heading", { name: "영업 준비를 끝내요" })).toBeVisible();
    await expect(page.getByRole("button", { name: /세팅 완료/ })).toBeDisabled();

    // 부스 설정 (B4) — 입금 정보
    await page.goto("/app/settings");
    await page.getByLabel("예금주").fill("이투이");
    await page.getByLabel("은행").fill("테스트은행");
    await page.getByLabel("계좌번호").fill(FAKE_ACCOUNT_NUMBER);
    await page.getByRole("button", { name: "저장하기" }).click();
    await expect(page.getByText("저장되었습니다")).toBeVisible();

    // 메뉴 (B3)
    await page.goto("/app/menu");
    await page.getByRole("button", { name: "메뉴 추가" }).first().click();
    const menuDialog = page.getByRole("dialog");
    await menuDialog.getByLabel("메뉴 이름").fill("E2E 어묵");
    await menuDialog.getByLabel("가격").fill("3000");
    await menuDialog.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("E2E 어묵")).toBeVisible();

    // 기기 (B5) — 주문 기기 · 호출 기기
    await page.goto("/app/devices");
    await expect(page.getByText("체험 부스 기본 한도")).toBeVisible();
    await expect(page.getByText("0 / 2대")).toBeVisible();
    await expect(page.getByText("0 / 1대")).toBeVisible();
    const issue = async (name: string, mode: "손님 주문" | "주문 현황판") => {
      await page.getByRole("button", { name: /기기 연결/ }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("기기 이름").fill(name);
      if (mode === "주문 현황판") {
        await dialog.getByRole("combobox").click();
        await page.getByRole("option", { name: new RegExp(`^${mode}`) }).click();
      }
      await dialog.getByRole("button", { name: "코드 만들기" }).click();
      await expect(dialog).toBeHidden();
      const code = page.getByLabel(/^연결 코드 \d{6}$/);
      await expect(code).toBeVisible();
      return (await code.textContent())!.trim();
    };
    const pair = async (code: string, expected: RegExp) => {
      const tablet = await browser.newContext();
      const kiosk = await tablet.newPage();
      await kiosk.goto("/k/pair");
      await kiosk.locator('input[name="code"]').fill(code);
      await kiosk.getByRole("button", { name: "기기 연결" }).click();
      await kiosk.waitForURL(expected);
      await tablet.close();
    };
    const orderCode = await issue("E2E 입구 태블릿", "손님 주문");
    await pair(orderCode, /\/k\/menu$/);
    await page.reload();
    await expect(page.getByText("1 / 2대")).toBeVisible();
    const displayCode = await issue("E2E 현황판", "주문 현황판");
    await pair(displayCode, /\/k\/display$/);
    await page.reload();
    await expect(page.getByText("연결됨")).toHaveCount(2);
    await expect(page.getByText("1 / 1대")).toBeVisible();
    await expect(page.getByText("한도 도달")).toBeVisible();
    await page.getByRole("button", { name: /기기 연결/ }).first().click();
    await page.getByRole("dialog").getByRole("combobox").click();
    await expect(page.getByRole("option", { name: /^주문 현황판/ })).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").getByRole("button", { name: "취소" }).click();
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // 세팅 완료 → 영업 시작
    await page.goto("/app");
    await page.getByRole("button", { name: /세팅 완료/ }).click();
    await page.getByRole("button", { name: "영업 시작" }).click();
    await expect(page.getByRole("heading", { name: "주문" })).toBeVisible();
    await expect(page.getByText(/영업 중 · \d{2}:\d{2} 시작/)).toBeVisible();

    const [row] = await db()`SELECT status FROM booth WHERE id = ${booth.id}`;
    expect(row?.status).toBe("active");
    const kiosks = await db()`SELECT mode FROM kiosk WHERE booth_id = ${booth.id} AND token_hash IS NOT NULL AND revoked_at IS NULL ORDER BY mode`;
    expect(kiosks.map((k) => String(k.mode)).sort()).toEqual(["display", "order"]);
    const actions = await auditActions(booth.id);
    for (const action of ["auth.login", "booth.settings_updated", "menu.created", "kiosk.pairing_issued", "kiosk.paired", "booth.activated", "business_day.opened"]) {
      expect(actions, `감사 기록 ${action}`).toContain(action);
    }
    expect(actions.filter((a) => a === "kiosk.paired")).toHaveLength(2);
  });
});

test.describe("E2E-02 staff — 메뉴 일반 편집 · 주문 상태 · 마감", () => {
  let booth: SeedBooth;
  test.beforeAll(async () => {
    booth = await seedBooth({
      key: "OPS", payment: true, orderSteps: 1, staff: true, openDay: true,
      menu: [{ name: "E2E 떡볶이", price: 4000 }],
      kiosks: [{ name: "E2E 주문", mode: "order", state: "paired" }],
      pendingOrders: [{ kiosk: "E2E 주문", method: "cash" }],
    });
  });

  test("허용된 작업은 성공하고 staff 이름으로 감사 기록이 남는다", async ({ context, page }) => {
    await signInAs(context, booth.staff!.sessionToken);

    // 메뉴 추가 · 품절 전환은 허용, 삭제 버튼은 없다
    await page.goto("/app/menu");
    await page.getByRole("button", { name: "메뉴 추가" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("메뉴 이름").fill("E2E 순대");
    await dialog.getByLabel("가격").fill("3500");
    await dialog.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("E2E 순대")).toBeVisible();
    await page.getByRole("switch", { name: "E2E 떡볶이 품절" }).click();
    await expect(page.getByText("품절로 바꿨습니다")).toBeVisible();
    await expect(page.getByRole("button", { name: /삭제$/ })).toHaveCount(0);

    // 주문 — 현금 받음 (1단계 → 바로 완료)
    await page.goto("/app");
    await page.getByRole("button", { name: /현금 받음/ }).click();
    const cash = page.getByRole("dialog");
    await cash.getByRole("button", { name: "확인" }).click();
    await expect(page.getByText(/거스름돈/)).toBeVisible();

    // 마감
    await page.goto("/app/close");
    await page.getByRole("button", { name: "마감하기" }).click();
    await confirmDialog(page);
    await expect(page.getByText(/마감했습니다/)).toBeVisible();

    const sql = db();
    const [menu] = await sql`SELECT is_sold_out FROM menu_item WHERE id = ${booth.menu[0]!.id}`;
    expect(menu?.is_sold_out).toBe(true);
    const [order] = await sql`SELECT status FROM "order" WHERE id = ${booth.orders[0]!.id}`;
    expect(order?.status).toBe("COMPLETED");
    const [day] = await sql`SELECT closed_at FROM business_day WHERE id = ${booth.dayId}`;
    expect(day?.closed_at).not.toBeNull();
    const byStaff = await sql<{ action: string }[]>`
      SELECT action FROM audit_log WHERE booth_id = ${booth.id} AND actor_id = ${booth.staff!.id} ORDER BY created_at`;
    expect(byStaff.map((r) => r.action)).toEqual(
      expect.arrayContaining(["menu.created", "menu.sold_out_changed", "order.status_changed", "business_day.closed"]),
    );
  });
});

test.describe("E2E-03 staff — owner 전용 URL · Action 직접 호출", () => {
  let booth: SeedBooth;
  test.beforeAll(async () => {
    booth = await seedBooth({
      key: "STF", payment: true, staff: true, openDay: true,
      menu: [{ name: "E2E 김밥", price: 3000 }],
      kiosks: [{ name: "E2E 주문", mode: "order", state: "paired" }],
    });
  });

  test("owner 전용 화면은 /app 으로 돌려보내고 내용을 한 줄도 보내지 않는다", async ({ context, page }) => {
    await signInAs(context, booth.staff!.sessionToken);
    await page.goto("/app");
    const nav = page.getByRole("navigation", { name: "부스 운영" });
    await expect(nav.getByRole("link", { name: "메뉴" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "리포트" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "부스 설정" })).toHaveCount(0);

    for (const path of ["/app/settings", "/app/settings/payment-guide", "/app/devices", "/app/team", "/app/report", "/app/account/billing"]) {
      await page.goto(path);
      await page.waitForURL(/\/app$/);
      const raw = await context.request.get(path, { maxRedirects: 0 });
      const body = await raw.text();
      expect(body, `${path} 응답에 계좌번호`).not.toContain(FAKE_ACCOUNT_NUMBER);
      expect(body, `${path} 응답에 owner 이메일`).not.toContain(booth.owner.email);
    }
    const csv = await context.request.get("/app/report/export?from=2026-01-01&to=2026-01-02", { maxRedirects: 0 });
    expect(csv.status()).toBe(307);
    expect(csv.headers()["location"]).toBe("/app");
    expect(csv.headers()["content-type"] ?? "").not.toContain("text/csv");
  });

  test("owner 전용 Action 을 직접 불러도 변경·감사 기록이 0 이다", async ({ context }) => {
    await signInAs(context, booth.staff!.sessionToken);
    const before = await boothFingerprint(booth.id);
    const kioskId = booth.kiosks["E2E 주문"]!.id;
    const calls: [string, { file: string; name: string }, unknown[]][] = [
      ["/app/settings", ACTIONS.saveSettings, [{}, {}]],
      ["/app/devices", ACTIONS.createDevice, [{ name: "E2E 몰래", mode: "order" }]],
      ["/app/devices", ACTIONS.changeDeviceMode, [kioskId, "display"]],
      ["/app/devices", ACTIONS.revokeDevice, [kioskId]],
      ["/app/team", ACTIONS.createInvite, ["e2e+intruder@example.invalid"]],
      ["/app/team", ACTIONS.changeRole, [booth.owner.id, "staff"]],
      ["/app/menu", ACTIONS.archiveMenu, [booth.menu[0]!.id]],
    ];
    for (const [path, action, args] of calls) {
      const reply = await callAction(context.request, path, action, args);
      expect(reply.redirect, `${action.name} 는 /app 으로 돌려보내야 한다`).toMatch(/^\/app(;|$)/);
      expect(actionResult(reply)).toBeNull();
    }
    expect(await boothFingerprint(booth.id)).toBe(before);
  });
});
