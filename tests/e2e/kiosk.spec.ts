/**
 * 키오스크 — 주문 기기(E2E-04) · 호출 기기(E2E-05) · 공용 기기 잔존물(E2E-10).
 * 05_수용_시나리오.md §1
 */
import { expect, test, type Page } from "@playwright/test";
import { ACTIONS, actionResult, callAction, pairAs } from "./fixtures/actors";
import { closeDb, db, seedBooth, type SeedBooth } from "./fixtures/db";

test.afterAll(closeDb);

const CART_KEY = "bb-buyer-cart-v1";

async function storedCart(page: Page) {
  return page.evaluate((key) => {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as { lines: unknown[]; attempt: unknown; receiptId: string | null }) : null;
  }, CART_KEY);
}

test.describe("E2E-04 주문 기기 — 연결 → 메뉴 → 장바구니 → 주문 → 같은 주문 재제출", () => {
  let booth: SeedBooth;
  test.beforeAll(async () => {
    booth = await seedBooth({
      key: "K", payment: true, openDay: true,
      menu: [{ name: "E2E 떡볶이", price: 4000 }, { name: "E2E 어묵", price: 2000 }],
      kiosks: [{ name: "E2E 입구", mode: "order", state: "code" }],
    });
  });

  test("응답을 잃어버린 뒤 다시 확인해도 주문 1건 · 대기번호 1개", async ({ page }) => {
    const pairingCode = booth.kiosks["E2E 입구"]!.pairingCode!;
    await page.goto(`/k/pair#code=${pairingCode}`);
    await expect(page.locator('input[name="code"]')).toHaveValue(pairingCode);
    await expect(page).toHaveURL(/\/k\/pair$/);
    await page.getByRole("button", { name: "기기 연결" }).click();
    await page.waitForURL(/\/k\/menu$/);

    await page.getByRole("button", { name: "E2E 떡볶이 담기" }).click();
    await page.getByRole("button", { name: "E2E 떡볶이 하나 더하기" }).click();
    await page.getByRole("button", { name: "E2E 어묵 담기" }).click();
    await expect(page.getByText("3개 담음")).toBeVisible();
    await page.getByRole("link", { name: "주문하기" }).click();
    await page.waitForURL(/\/k\/cart$/);
    await expect(page.getByText("10,000원").first()).toBeVisible();
    await page.getByRole("button", { name: /현금/ }).click();

    // 첫 제출: 서버는 처리하지만 응답이 기기에 닿지 않는다 (축제장 네트워크)
    let lost = 0;
    await page.route("**/k/cart", async (route) => {
      if (route.request().method() === "POST" && route.request().headers()["next-action"] && lost === 0) {
        lost += 1;
        await route.fetch();
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    await page.getByRole("button", { name: "주문하기" }).click();
    await expect(page.getByText(/주문 결과를 확인하지 못했어요/)).toBeVisible();
    expect(lost).toBe(1);
    const retry = page.getByRole("button", { name: "같은 주문 다시 확인" });
    await expect(retry).toBeVisible();
    // 재시도를 기다리는 동안 수량을 바꿀 수 없다
    await expect(page.getByRole("button", { name: "E2E 떡볶이 하나 더하기" })).toBeDisabled();

    await retry.click();
    await page.waitForURL(/\/k\/done\?order=/);
    await expect(page.getByText("대기번호")).toBeVisible();
    const orderId = new URL(page.url()).searchParams.get("order")!;

    const kioskId = booth.kiosks["E2E 입구"]!.id;
    const orders = await db()`SELECT id, queue_number, total_amount, status FROM "order" WHERE booth_id = ${booth.id}`;
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ id: orderId, total_amount: 10000, status: "PENDING" });
    await expect(page.getByRole("heading", { name: String(orders[0]!.queue_number), exact: true })).toBeVisible();
    const [counter] = await db()`SELECT last_number FROM queue_counter WHERE booth_id = ${booth.id}`;
    expect(counter?.last_number).toBe(orders[0]!.queue_number);
    const created = await db()`SELECT count(*)::int AS n FROM audit_log WHERE booth_id = ${booth.id} AND action = 'order.created'`;
    expect(created[0]?.n).toBe(1);
    const [items] = await db()`SELECT count(*)::int AS n FROM order_item WHERE order_id = ${orderId}`;
    expect(items?.n).toBe(2);
    const [kiosk] = await db()`SELECT id FROM "order" WHERE id = ${orderId} AND kiosk_id = ${kioskId}`;
    expect(kiosk).toBeTruthy();
  });
});

test.describe("E2E-05 호출 기기 — 조회만, 주문 생성 불가", () => {
  let booth: SeedBooth;
  test.beforeAll(async () => {
    booth = await seedBooth({
      key: "D", payment: true, openDay: true,
      menu: [{ name: "E2E 떡볶이", price: 4000 }],
      kiosks: [{ name: "E2E 현황판", mode: "display", state: "paired" }, { name: "E2E 주문", mode: "order", state: "paired" }],
      pendingOrders: [{ kiosk: "E2E 주문" }],
    });
    await db()`UPDATE "order" SET status = 'COMPLETED', called_at = now(), paid_at = now(), completed_at = now() WHERE id = ${booth.orders[0]!.id}`;
  });

  test("호출 목록은 보이고 주문 화면·주문 Action 은 막힌다", async ({ context, page }) => {
    await pairAs(context, booth.kiosks["E2E 현황판"]!.token!);
    await page.goto("/k/display");
    await expect(page.getByText(booth.name).first()).toBeVisible();
    await expect(page.getByText(String(booth.orders[0]!.queueNumber)).first()).toBeVisible();

    for (const path of ["/k/menu", "/k/cart", "/k/done?order=" + booth.orders[0]!.id, "/k/pair", "/k"]) {
      await page.goto(path);
      await page.waitForURL(/\/k\/display$/);
    }

    const before = await db()`SELECT count(*)::int AS n FROM "order" WHERE booth_id = ${booth.id}`;
    const reply = await callAction(context.request, "/k/cart", ACTIONS.createKioskOrder, [{
      idempotencyKey: crypto.randomUUID(), paymentMethod: "cash",
      lines: [{ menuItemId: booth.menu[0]!.id, quantity: 1, expectedPrice: 4000 }],
    }]);
    expect(actionResult(reply)).toMatchObject({ ok: false, reauth: true });
    const after = await db()`SELECT count(*)::int AS n FROM "order" WHERE booth_id = ${booth.id}`;
    expect(after[0]?.n).toBe(before[0]?.n);

    const status = await context.request.get("/k/status?menu=1");
    const json = await status.json();
    expect(json.mode).toBe("display");
    expect(json.items).toBeUndefined();
  });
});

test.describe("E2E-10 공용 기기 — 주문 완료 · 60초 방치 · 뒤로가기 뒤 남는 것 없음", () => {
  let booth: SeedBooth;
  test.beforeAll(async () => {
    booth = await seedBooth({
      key: "P", payment: true, openDay: true,
      menu: [{ name: "E2E 떡볶이", price: 4000 }],
      kiosks: [{ name: "E2E 주문", mode: "order", state: "paired" }],
    });
  });

  test("주문 완료 후 다음 손님 → 뒤로가기해도 앞 손님 번호·장바구니가 없다", async ({ context, page }) => {
    await pairAs(context, booth.kiosks["E2E 주문"]!.token!);
    await page.goto("/k/menu");
    await page.getByRole("button", { name: "E2E 떡볶이 담기" }).click();
    await page.getByRole("link", { name: "주문하기" }).click();
    await page.getByRole("button", { name: /현금/ }).click();
    await page.getByRole("button", { name: "주문하기" }).click();
    await page.waitForURL(/\/k\/done\?order=/);
    const [order] = await db()`SELECT queue_number FROM "order" WHERE booth_id = ${booth.id}`;
    const queue = String(order!.queue_number);
    await expect(page.getByRole("heading", { name: queue, exact: true })).toBeVisible();

    // 문자 발송이 꺼져 있으면(fail-closed) 전화번호 칸 자체가 없다
    await expect(page.locator('input[type="tel"]')).toHaveCount(0);
    await expect(page.locator('input[autocomplete]:not([autocomplete="off"])')).toHaveCount(0);

    const doneUrl = page.url();
    await page.getByRole("button", { name: /다음 손님/ }).click();
    await page.waitForURL(/\/k\/menu$/);
    expect(await storedCart(page)).toMatchObject({ lines: [], attempt: null, receiptId: null });

    // 안내 화면은 history 에서 교체(replace)된다 — 뒤로가기로 앞 손님 안내에 닿지 않는다
    await page.goBack();
    await expect(page.getByRole("heading", { name: "메뉴를 골라 주세요" })).toBeVisible();
    expect(page.url()).not.toContain("/k/done");
    await expect(page.getByRole("heading", { name: queue, exact: true })).toHaveCount(0);
    expect(await storedCart(page)).toMatchObject({ lines: [], attempt: null, receiptId: null });

    // 주소를 직접 다시 열어도 번호·금액 대신 종료 안내만 보인다
    await page.goto(doneUrl);
    await expect(page.getByText("종료된 주문 안내예요")).toBeVisible();
    await expect(page.getByRole("heading", { name: queue, exact: true })).toHaveCount(0);
    await expect(page.getByText("4,000원")).toHaveCount(0);
  });

  test("장바구니를 60초 방치하면 비우고 메뉴로 돌아간다", async ({ context, page }) => {
    await pairAs(context, booth.kiosks["E2E 주문"]!.token!);
    await page.clock.install();
    await page.goto("/k/menu");
    await page.getByRole("button", { name: "E2E 떡볶이 담기" }).click();
    await page.getByRole("link", { name: "주문하기" }).click();
    await page.waitForURL(/\/k\/cart$/);
    expect((await storedCart(page))?.lines).toHaveLength(1);

    await page.clock.runFor(61_000);
    await page.waitForURL(/\/k\/menu$/);
    expect(await storedCart(page)).toMatchObject({ lines: [], attempt: null });
    await expect(page.getByText(/개 담음/)).toHaveCount(0);

    // 장바구니 화면을 직접 다시 열어도 비어 있다
    await page.goto("/k/cart");
    await expect(page.getByText("장바구니가 비어 있어요")).toBeVisible();
    expect((await storedCart(page))?.lines).toEqual([]);
  });

  test("현금 주문 안내는 8초 뒤 스스로 닫히고 번호를 남기지 않는다", async ({ context, page }) => {
    await pairAs(context, booth.kiosks["E2E 주문"]!.token!);
    await page.clock.install();
    await page.goto("/k/menu");
    await page.getByRole("button", { name: "E2E 떡볶이 담기" }).click();
    await page.getByRole("link", { name: "주문하기" }).click();
    await page.getByRole("button", { name: /현금/ }).click();
    await page.getByRole("button", { name: "주문하기" }).click();
    await page.waitForURL(/\/k\/done\?order=/);
    await expect(page.getByText("대기번호")).toBeVisible();

    // 자동 복귀는 메뉴로 **한 번만** 이동한다. 두 번 이동하면 첫 이동이 중단(ERR_ABORTED)되어 이 테스트가 가끔 실패했다 (2026-09-15)
    let menuNavigations = 0;
    page.on("request", (request) => {
      if (request.isNavigationRequest() && new URL(request.url()).pathname === "/k/menu") menuNavigations += 1;
    });
    await page.clock.runFor(10_000);
    await expect(page).toHaveURL(/\/k\/menu$/);
    expect(await storedCart(page)).toMatchObject({ lines: [], attempt: null, receiptId: null });
    await expect(page.getByText("대기번호")).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(menuNavigations).toBe(1);
  });
});
