/**
 * 이용권 만료(E2E-09) — owner 는 기록 회수와 이용권 안내, 운영 변경은 owner·staff·kiosk 모두 차단.
 * 05_수용_시나리오.md §1 · lib/policy/authorize.ts (expired + MUTATIONS → READ_ONLY · OPERATIONS/kiosk → ENTITLEMENT_REQUIRED)
 *
 * 만료는 subscription 행(status expired, period_end 과거)으로 시드한다. 결제 연동(그로블)은 부르지 않는다.
 */
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ACTIONS, actionResult, callAction, pairAs, signInAs } from "./fixtures/actors";
import { boothFingerprint, closeDb, seedBooth, seoulToday, type SeedBooth } from "./fixtures/db";

test.afterAll(closeDb);

let booth: SeedBooth;
test.beforeAll(async () => {
  booth = await seedBooth({
    key: "EXP", entitlement: "expired", payment: true, staff: true, openDay: true,
    menu: [{ name: "E2E 떡볶이", price: 4000 }],
    kiosks: [{ name: "E2E 주문", mode: "order", state: "paired" }],
    pendingOrders: [{ kiosk: "E2E 주문", method: "cash" }],
  });
});

test.describe("E2E-09 만료된 이용권", () => {
  test("owner — 읽기 전용 안내와 이용권 링크, 기록 조회·CSV 회수는 된다, 변경 Action 은 거부", async ({ context, page }) => {
    await signInAs(context, booth.owner.sessionToken);
    await page.goto("/app");
    await expect(page.getByText(/이용 기간이 끝나 읽기 전용입니다/)).toBeVisible();
    await expect(page.getByRole("link", { name: "이용권 보기" })).toHaveAttribute("href", "/plans");
    await expect(page.getByText("현재 부스는 읽기 전용입니다.")).toBeVisible();
    await expect(page.getByRole("button", { name: /현금 받음/ })).toBeDisabled();

    await page.goto("/app/menu");
    await expect(page.getByRole("button", { name: "메뉴 추가" }).first()).toBeDisabled();
    await page.goto("/app/settings");
    await expect(page.getByRole("button", { name: "저장하기" })).toBeDisabled();

    await page.goto("/app/report?view=orders");
    await expect(page.getByRole("cell", { name: "900", exact: true })).toBeVisible();
    const today = seoulToday();
    const csv = await context.request.get(`/app/report/export?from=${today}&to=${today}`);
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-type"]).toContain("text/csv");

    const before = await boothFingerprint(booth.id);
    const replies = [
      await callAction(context.request, "/app/menu", ACTIONS.saveMenu, [{ name: "E2E 만료 후 추가", price: 1000 }]),
      await callAction(context.request, "/app/menu", ACTIONS.toggleSoldOut, [booth.menu[0]!.id, true]),
      await callAction(context.request, "/app/devices", ACTIONS.createDevice, [{ name: "E2E 만료 후 기기", mode: "order" }]),
      await callAction(context.request, "/app", ACTIONS.changeOrderStatus, [{ orderId: booth.orders[0]!.id, from: "PENDING", to: "COMPLETED", cashReceived: 4000 }]),
    ];
    for (const reply of replies) expect(actionResult(reply)).toMatchObject({ ok: false });
    expect(await boothFingerprint(booth.id)).toBe(before);
  });

  test("staff — 안내만 보이고 영업·주문 처리는 거부", async ({ context, page }) => {
    await signInAs(context, booth.staff!.sessionToken);
    await page.goto("/app");
    await expect(page.getByText(/이용 기간이 끝나 읽기 전용입니다/)).toBeVisible();
    await expect(page.getByRole("link", { name: "이용권 보기" })).toHaveCount(0);

    const before = await boothFingerprint(booth.id);
    const replies = [
      await callAction(context.request, "/app", ACTIONS.changeOrderStatus, [{ orderId: booth.orders[0]!.id, from: "PENDING", to: "CANCELLED", reason: "E2E 만료" }]),
      await callAction(context.request, "/app/menu", ACTIONS.toggleSoldOut, [booth.menu[0]!.id, true]),
    ];
    for (const reply of replies) expect(actionResult(reply)).toMatchObject({ ok: false });
    expect(await boothFingerprint(booth.id)).toBe(before);
  });

  test("주문 기기 — 이용 기간 종료 안내, 주문 Action 은 주문을 만들지 않는다", async ({ context, page }) => {
    await pairAs(context, booth.kiosks["E2E 주문"]!.token!);
    await page.goto("/k/menu");
    await expect(page.getByRole("heading", { name: "이용 기간이 종료되었어요" })).toBeVisible();
    await expect(page.getByRole("button", { name: /담기$/ })).toHaveCount(0);

    const before = await boothFingerprint(booth.id);
    const reply = await callAction(context.request, "/k/cart", ACTIONS.createKioskOrder, [{
      idempotencyKey: randomUUID(), paymentMethod: "cash",
      lines: [{ menuItemId: booth.menu[0]!.id, quantity: 1, expectedPrice: 4000 }],
    }]);
    expect(actionResult(reply)).toMatchObject({ ok: false });
    expect(await boothFingerprint(booth.id)).toBe(before);
  });
});
