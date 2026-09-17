import { expect, test } from "@playwright/test";
import { adminAs } from "./fixtures/actors";
import { closeDb, db, seedAdmin, seedAdminSession, seedBooth, type SeedBooth } from "./fixtures/db";

test.afterAll(closeDb);

let booth: SeedBooth;
let token: string;

test.beforeAll(async () => {
  booth = await seedBooth({
    key: "ADMINOBS",
    payment: true,
    openDay: true,
    entitlement: "active",
    menu: [{ name: "E2E 운영 떡볶이", price: 4500 }],
    kiosks: [{ name: "주문 태블릿", mode: "order", state: "paired" }],
    pendingOrders: [{ kiosk: "주문 태블릿", method: "transfer" }],
  });
  const admin = await seedAdmin();
  token = (await seedAdminSession(admin.id, "e2e-admin-observability")).token;
  const order = booth.orders[0]!;
  await db()`INSERT INTO notification_outbox (booth_id, order_id, status, attempts, last_error_code)
    VALUES (${booth.id}, ${order.id}, 'failed', 2, 'E2E_SMS_FAILED')`;
  await db()`INSERT INTO email_outbox (booth_id, account_id, template, dedupe_key, status, attempts, last_error_code)
    VALUES (${booth.id}, ${booth.owner.id}, 'subscription-activated', ${`e2e-admin-${booth.id}`}, 'failed', 3, 'E2E_MAIL_FAILED')`;
  await db()`INSERT INTO billing_checkout
    (booth_id, account_id, plan_key, expected_amount, festival_start, period_start, period_end, reference_hash, status, expires_at)
    VALUES (${booth.id}, ${booth.owner.id}, 'festival', 19900, current_date, now(), now()+interval '2 days', ${booth.id.replaceAll("-", "").repeat(2)}, 'conflict', now()+interval '1 hour')`;
  await db()`INSERT INTO ops_job_run (job, status, processed) VALUES ('email-outbox', 'failed', 1)`;
  await db()`INSERT INTO audit_log (booth_id, actor_type, actor_id, action, target_type, target_id, reason)
    VALUES (${booth.id}, 'account', ${booth.owner.id}, 'order.status_changed', 'order', ${order.id}, 'E2E 주문 상태 확인')`;
});

test.beforeEach(async ({ context }) => {
  await adminAs(context, token);
});

test("관리자 전 페이지가 태블릿형 셸과 한국어 운영 정보를 제공한다", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "운영 개요" })).toBeVisible();
  await expect(page.getByRole("link", { name: booth.name, exact: true })).toBeVisible();
  await expect(
    page
      .locator("span")
      .filter({ hasText: /^운영 가능$/ })
      .first(),
  ).toBeVisible();
  const shell = page.locator("main");
  expect(await shell.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBeLessThanOrEqual(
    1180,
  );
  await expect(page.getByRole("link", { name: "운영 개요" })).toHaveAttribute("aria-current", "page");

  await page.goto("/admin/events");
  await expect(page.getByRole("heading", { name: "운영 이벤트" })).toBeVisible();
  await expect(page.getByText("결제 정보 불일치").first()).toBeVisible();
  await expect(page.getByText("이메일 최종 실패").first()).toBeVisible();
  await expect(page.getByText("이메일 발송 실패").first()).toBeVisible();

  await page.goto("/admin/audit");
  await expect(page.getByRole("heading", { name: "변경 기록" })).toBeVisible();
  await expect(page.getByText("주문 상태 변경").first()).toBeVisible();

  await page.goto("/admin/schools");
  await expect(page.getByRole("heading", { name: "목록에 없는 학교" })).toBeVisible();
  await page.goto("/admin/security");
  await expect(page.getByRole("heading", { name: "관리자 보안 설정" })).toBeVisible();
});

test("부스 상세에서 결제·기기·메시지·변경 기록을 보고 자동 갱신 감사는 중복되지 않는다", async ({ page }) => {
  await page.goto(`/admin/booth/${booth.id}`);
  await page.getByLabel("조회·변경 사유").fill("E2E 고객 지원 확인");
  await page.getByRole("button", { name: "사유 기록 후 상세 조회" }).click();
  await expect(page.getByRole("heading", { name: booth.name })).toBeVisible();

  await page.getByRole("tab", { name: "결제" }).click();
  await expect(page.getByText("결제 정보 불일치")).toBeVisible();
  await page.getByRole("tab", { name: "기기" }).click();
  await expect(page.getByText("주문 태블릿", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "메시지" }).click();
  await expect(page.getByText("최종 실패", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "변경 기록" }).click();
  await expect(page.getByText("주문 상태 변경")).toBeVisible();

  await page.waitForTimeout(5500);
  const [reads] = await db()<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log
    WHERE actor_type='superadmin' AND action='superadmin.read' AND booth_id=${booth.id}
      AND reason='E2E 고객 지원 확인' AND created_at > now()-interval '2 minutes'`;
  expect(reads?.n).toBe(1);
});

test("모바일에서 관리자 메뉴를 열고 현재 위치를 확인한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/events");
  await page.getByRole("button", { name: "관리자 메뉴 열기" }).click();
  const nav = page.getByRole("navigation", { name: "관리자 모바일 메뉴" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "운영 이벤트" })).toHaveAttribute("aria-current", "page");
  expect(await page.locator("body").evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});
