/**
 * S3-1 — `/app` 로딩 경계(app/app/loading.tsx)가 권한 redirect 를 새게 만들지 않는지.
 * 07_구조_개선_통합.md §5
 *
 * 로딩 경계가 있으면 응답이 스트리밍되고 `requireOwner()` 의 redirect 가 307 대신
 * 200 + 클라이언트 이동으로 바뀔 수 있다. 상태 코드와 상관없이 **staff 가 받는 바이트에
 * owner 화면 내용이 한 조각도 없어야 한다.** 같은 표식이 owner 응답에는 있는지(양성 대조)도 함께 본다.
 *
 * 두 가지 응답을 본다.
 *   - 문서 요청(HTML) — 주소창에 직접 입력
 *   - 화면 전환 요청(RSC) — owner 가 실제로 링크를 눌러 나간 요청(주소·헤더)을 그대로 staff 쿠키로 다시 보낸다.
 *     Next 는 `_rsc` 값과 라우터 헤더가 맞지 않으면 문서 주소로 돌려보내므로(307) 손으로 만든 요청은 쓰지 않는다.
 *
 * R-7 — 없는 키오스크 주소(/k/…)는 app/k/loading.tsx 때문에 200 으로 스트리밍된다.
 *   결정: 그대로 둔다. 404 화면이 그려지고 `noindex` 가 붙으며, 키오스크 주소는 외부에 링크되지 않는다.
 *   이 결정이 계속 참인지 여기서 확인한다.
 */
import { expect, test, type Page } from "@playwright/test";
import { signInAs } from "./fixtures/actors";
import { closeDb, FAKE_ACCOUNT_NUMBER, seedBooth, type SeedBooth } from "./fixtures/db";

test.afterAll(closeDb);

let booth: SeedBooth;
test.beforeAll(async () => {
  booth = await seedBooth({
    key: "LB", payment: true, staff: true, openDay: true,
    menu: [{ name: "E2E 떡볶이", price: 4000 }],
    kiosks: [{ name: "E2E 비밀 태블릿", mode: "order", state: "paired" }],
  });
});

const OWNER_ONLY = (b: SeedBooth): { path: string; markers: string[] }[] => [
  { path: "/app/settings", markers: [FAKE_ACCOUNT_NUMBER, "손님에게 보일 정보와 주문 처리 방식을 정해요."] },
  { path: "/app/settings/payment-guide", markers: [FAKE_ACCOUNT_NUMBER, "주문 후 결제 안내"] },
  { path: "/app/devices", markers: ["E2E 비밀 태블릿", "손님 주문 태블릿과 주문 현황판을 연결하고"] },
  { path: "/app/team", markers: [b.owner.email, "운영 팀원을 초대하고 역할을 관리해요."] },
  { path: "/app/report", markers: ["완료된 주문만 매출로 집계합니다."] },
  { path: "/app/account/billing", markers: ["부스벨 이용 기간과 결제 안내를 확인합니다."] },
];

type Captured = { url: string; headers: Record<string, string>; prefetch: boolean };

/** owner 가 링크를 눌러 owner 전용 화면 6곳을 도는 동안 나간 RSC 요청(프리페치 포함)을 모은다 */
async function captureOwnerNavigation(page: Page): Promise<Map<string, Captured[]>> {
  const targets = new Set(OWNER_ONLY(booth).map((item) => item.path));
  const captured = new Map<string, Captured[]>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    const headers = request.headers();
    if (!headers["rsc"] || !targets.has(url.pathname)) return;
    const keep = Object.fromEntries(Object.entries(headers).filter(([name]) => name === "rsc" || name.startsWith("next-")));
    const list = captured.get(url.pathname) ?? [];
    list.push({ url: url.pathname + url.search, headers: keep, prefetch: Boolean(headers["next-router-prefetch"]) });
    captured.set(url.pathname, list);
  });
  const go = async (name: string, path: string, exact = true) => {
    await page.getByRole("link", { name, exact }).first().click();
    await page.waitForURL((url) => url.pathname === path);
  };
  await page.goto("/app");
  await go("부스 설정", "/app/settings");
  await go("결제 안내", "/app/settings/payment-guide");
  await go("기본 설정", "/app/settings");
  await go("기기", "/app/devices");
  await go("부스 설정", "/app/settings");
  await go("팀원", "/app/team");
  await go("리포트", "/app/report");
  await go("내 계정", "/app/account");
  await go("내 이용권", "/app/account/billing");
  await go("계정 정보", "/app/account");
  await go("내 이용권", "/app/account/billing");
  return captured;
}

test("owner 응답에는 표식이 있다 (양성 대조) · staff 는 HTML·RSC 어느 응답으로도 받지 않는다", async ({ browser }) => {
  const owner = await browser.newContext();
  await signInAs(owner, booth.owner.sessionToken);
  const ownerPage = await owner.newPage();
  const captured = await captureOwnerNavigation(ownerPage);

  const staff = await browser.newContext();
  await signInAs(staff, booth.staff!.sessionToken);

  for (const { path, markers } of OWNER_ONLY(booth)) {
    const requests = captured.get(path) ?? [];
    const navigations = requests.filter((item) => !item.prefetch);
    expect(navigations.length, `${path} 화면 전환 RSC 요청을 잡지 못했다`).toBeGreaterThan(0);

    // 양성 대조 — owner 는 같은 요청으로 표식을 받는다
    const ownerHtml = await owner.request.get(path, { maxRedirects: 0 });
    expect(ownerHtml.status(), path).toBe(200);
    const ownerHtmlBody = await ownerHtml.text();
    const ownerRsc = await owner.request.get(navigations[0]!.url, { maxRedirects: 0, headers: navigations[0]!.headers });
    expect(ownerRsc.status(), `${path} owner RSC`).toBe(200);
    const ownerRscBody = await ownerRsc.text();
    for (const marker of markers) {
      expect(ownerHtmlBody, `${path} owner HTML 에 ${marker}`).toContain(marker);
      expect(ownerRscBody, `${path} owner RSC 에 ${marker}`).toContain(marker);
    }

    // staff — 문서 요청
    const html = await staff.request.get(path, { maxRedirects: 0 });
    const htmlBody = await html.text();
    for (const marker of markers) expect(htmlBody, `${path} staff HTML 에 ${marker}`).not.toContain(marker);
    if (html.status() === 307) expect(html.headers()["location"]).toBe("/app");
    else {
      expect(html.status(), path).toBe(200);
      expect(htmlBody, `${path} 이동 지시`).toMatch(/NEXT_REDIRECT|http-equiv="refresh"/);
    }

    // staff — owner 가 보낸 화면 전환·프리페치 요청을 그대로
    for (const request of requests) {
      const rsc = await staff.request.get(request.url, { maxRedirects: 0, headers: request.headers });
      const body = await rsc.text();
      for (const marker of markers) expect(body, `${path} staff RSC(${request.prefetch ? "prefetch" : "navigation"}) 에 ${marker}`).not.toContain(marker);
    }
  }
  await owner.close();
  await staff.close();
});

test("staff 브라우저는 owner 전용 주소에서 /app 으로 간다 — 자바스크립트가 꺼져 있어도", async ({ browser, context, page }) => {
  await signInAs(context, booth.staff!.sessionToken);
  for (const { path } of OWNER_ONLY(booth)) {
    await page.goto(path);
    await page.waitForURL(/\/app$/);
    await expect(page.getByRole("heading", { name: "주문" })).toBeVisible();
    expect(await page.content()).not.toContain(FAKE_ACCOUNT_NUMBER);
  }

  const noJs = await browser.newContext({ javaScriptEnabled: false });
  await signInAs(noJs, booth.staff!.sessionToken);
  const noJsPage = await noJs.newPage();
  for (const path of ["/app/settings", "/app/team"]) {
    await noJsPage.goto(path);
    await noJsPage.waitForURL(/\/app$/);
    const content = await noJsPage.content();
    expect(content).not.toContain(FAKE_ACCOUNT_NUMBER);
    expect(content).not.toContain(booth.owner.email);
  }
  await noJs.close();
});

test("R-7 없는 키오스크 주소 — 404 화면과 noindex", async ({ request, page }) => {
  const response = await request.get("/k/e2e-없는-화면");
  expect([200, 404]).toContain(response.status());
  const body = await response.text();
  expect(body).toContain('name="robots" content="noindex"');
  await page.goto("/k/e2e-없는-화면");
  await expect(page.getByRole("heading", { name: "화면을 찾을 수 없어요" })).toBeVisible();
});
