/**
 * 부스 격리 — owner A 가 부스 B 의 id 를 넣어 부른다(E2E-06) · 키오스크 A 가 B 의 주문·메뉴를 넣는다(E2E-07).
 * 05_수용_시나리오.md §1 · 02_설계.md §7 불변식 1
 *
 * 「존재 여부를 드러내지 않는다」는 **B 의 실제 id** 와 **아무 데도 없는 id** 에 대한 응답이 같은지로 본다.
 */
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ACTIONS, actionResult, callAction, pairAs, signInAs } from "./fixtures/actors";
import { boothFingerprint, closeDb, seedBooth, seoulToday, type SeedBooth } from "./fixtures/db";

test.afterAll(closeDb);

let a: SeedBooth;
let b: SeedBooth;

test.beforeAll(async () => {
  const shape = {
    payment: true, openDay: true, staff: true,
    menu: [{ name: "E2E 떡볶이", price: 4000 }],
    kiosks: [{ name: "E2E 주문", mode: "order" as const, state: "paired" as const }, { name: "E2E 옆 주문", mode: "order" as const, state: "paired" as const }],
    pendingOrders: [{ kiosk: "E2E 주문" }],
  };
  a = await seedBooth({ key: "A", ...shape });
  b = await seedBooth({ key: "B", ...shape, pendingOrders: [{ kiosk: "E2E 주문" }, { kiosk: "E2E 주문" }, { kiosk: "E2E 주문" }] });
});

test.describe("E2E-06 owner A → booth B", () => {
  test("B 의 id 로 부른 Action 은 없는 id 와 같은 응답이고 B 는 한 줄도 바뀌지 않는다", async ({ context }) => {
    await signInAs(context, a.owner.sessionToken);
    const beforeB = await boothFingerprint(b.id);
    const beforeA = await boothFingerprint(a.id);
    const ghost = randomUUID();
    const cases: { path: string; action: { file: string; name: string }; args: (id: string) => unknown[]; id: string }[] = [
      { path: "/app/menu", action: ACTIONS.toggleSoldOut, args: (id) => [id, true], id: b.menu[0]!.id },
      { path: "/app/menu", action: ACTIONS.archiveMenu, args: (id) => [id], id: b.menu[0]!.id },
      { path: "/app/menu", action: ACTIONS.saveMenu, args: (id) => [{ id, name: "E2E 탈취", price: 1 }], id: b.menu[0]!.id },
      { path: "/app/devices", action: ACTIONS.changeDeviceMode, args: (id) => [id, "display"], id: b.kiosks["E2E 주문"]!.id },
      { path: "/app/devices", action: ACTIONS.revokeDevice, args: (id) => [id], id: b.kiosks["E2E 주문"]!.id },
      { path: "/app/team", action: ACTIONS.changeRole, args: (id) => [id, "staff"], id: b.owner.id },
      { path: "/app", action: ACTIONS.changeOrderStatus, args: (id) => [{ orderId: id, from: "PENDING", to: "CANCELLED", reason: "E2E 변조" }], id: b.orders[0]!.id },
    ];
    for (const item of cases) {
      const real = actionResult(await callAction(context.request, item.path, item.action, item.args(item.id)));
      const none = actionResult(await callAction(context.request, item.path, item.action, item.args(ghost)));
      expect(real, `${item.action.name} — B 의 id`).toMatchObject({ ok: false });
      expect(real, `${item.action.name} — B 의 id 와 없는 id 의 응답이 달라 존재가 샌다`).toEqual(none);
    }
    expect(await boothFingerprint(b.id)).toBe(beforeB);
    // A 에도 아무것도 생기지 않았다 (saveMenu 가 새 메뉴로 만들지 않는다)
    expect(await boothFingerprint(a.id)).toBe(beforeA);
  });

  test("B 를 가리키는 주소는 A 의 데이터만 보여 주거나 막는다", async ({ context, page }) => {
    await signInAs(context, a.owner.sessionToken);
    // 슈퍼어드민 화면은 부스 세션으로 열리지 않는다
    await page.goto(`/admin/booth/${b.id}`);
    await page.waitForURL(/\/admin\/login$/);
    // 정산표·리포트에는 A 의 주문(900번 1건)만 — B 에만 있는 901·902번이 없다
    const today = seoulToday();
    const csv = await context.request.get(`/app/report/export?from=${today}&to=${today}`);
    expect(csv.status()).toBe(200);
    const text = await csv.text();
    expect(text.trim().split("\r\n")).toHaveLength(2);
    expect(text).toContain(`,"900",`);
    expect(text).not.toContain(`,"901",`);
    await page.goto("/app/report?view=orders");
    await expect(page.getByRole("cell", { name: "900", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "901", exact: true })).toHaveCount(0);
  });

  test("다른 행위자의 쿠키는 다른 구역의 열쇠가 되지 않는다", async ({ browser }) => {
    const kioskOnly = await browser.newContext();
    await pairAs(kioskOnly, a.kiosks["E2E 주문"]!.token!);
    const kioskPage = await kioskOnly.newPage();
    await kioskPage.goto("/app");
    await kioskPage.waitForURL(/\/login\?next=%2Fapp$/);
    await kioskOnly.close();

    const ownerOnly = await browser.newContext();
    await signInAs(ownerOnly, a.owner.sessionToken);
    const ownerPage = await ownerOnly.newPage();
    await ownerPage.goto("/k/menu");
    await ownerPage.waitForURL(/\/k\/pair$/);
    const reply = await callAction(ownerOnly.request, "/k/cart", ACTIONS.createKioskOrder, [{
      idempotencyKey: randomUUID(), paymentMethod: "cash",
      lines: [{ menuItemId: a.menu[0]!.id, quantity: 1, expectedPrice: 4000 }],
    }]);
    expect(actionResult(reply)).toMatchObject({ ok: false, reauth: true });
    await ownerOnly.close();
  });
});

test.describe("E2E-07 kiosk A → booth B · 같은 부스의 다른 기기", () => {
  test("다른 부스·다른 기기의 주문 안내는 없는 주문과 똑같이 보인다", async ({ context, page }) => {
    await pairAs(context, a.kiosks["E2E 옆 주문"]!.token!);
    for (const target of [b.orders[0]!.id, a.orders[0]!.id, randomUUID()]) {
      await page.goto(`/k/done?order=${target}`);
      await expect(page.getByRole("heading", { name: "주문 안내를 찾을 수 없어요" })).toBeVisible();
      const status = await (await context.request.get(`/k/status?order=${target}`)).json();
      expect(status.order).toBeNull();
    }
  });

  test("B 의 메뉴로 주문을 넣어도 어느 부스에도 주문이 생기지 않는다", async ({ context }) => {
    await pairAs(context, a.kiosks["E2E 주문"]!.token!);
    const beforeA = await boothFingerprint(a.id);
    const beforeB = await boothFingerprint(b.id);
    const order = (menuItemId: string) => ({
      idempotencyKey: randomUUID(), paymentMethod: "cash",
      lines: [{ menuItemId, quantity: 1, expectedPrice: 4000 }],
    });
    const real = actionResult(await callAction(context.request, "/k/cart", ACTIONS.createKioskOrder, [order(b.menu[0]!.id)]));
    const none = actionResult(await callAction(context.request, "/k/cart", ACTIONS.createKioskOrder, [order(randomUUID())]));
    expect(real).toMatchObject({ ok: false });
    expect(real).toEqual(none);
    expect(await boothFingerprint(a.id)).toBe(beforeA);
    expect(await boothFingerprint(b.id)).toBe(beforeB);
  });
});
