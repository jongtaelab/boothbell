/**
 * 행위자 — 브라우저 컨텍스트에 쿠키를 심고, Server Action 을 직접 호출한다.
 *
 * 쿠키 이름·속성은 운영 빌드(`next start`, NODE_ENV=production)와 같다.
 *   세션 `__Host-bb_session` (path /) · 키오스크 `bb_kiosk` (path /k) · 관리자 `bb_admin` (path /admin, strict)
 *
 * Server Action 직접 호출(`callAction`)은 **화면이 버튼을 숨겨도 서버가 막는지** 보기 위한 것이다.
 * 빌드 산출물의 server-reference-manifest 에서 파일·함수 이름으로 action id 를 찾아
 * 브라우저가 보내는 것과 같은 모양(POST · Next-Action · JSON 인자)으로 보낸다.
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { APIRequestContext, BrowserContext } from "@playwright/test";
import { BASE_URL } from "./env";

export const SESSION_COOKIE = "__Host-bb_session";
export const KIOSK_COOKIE = "bb_kiosk";
export const ADMIN_COOKIE = "bb_admin";

export async function signInAs(context: BrowserContext, sessionToken: string): Promise<void> {
  await context.addCookies([{ name: SESSION_COOKIE, value: sessionToken, domain: "localhost", path: "/", httpOnly: true, secure: true, sameSite: "Lax" }]);
}

export async function pairAs(context: BrowserContext, kioskToken: string): Promise<void> {
  await context.addCookies([{ name: KIOSK_COOKIE, value: kioskToken, domain: "localhost", path: "/k", httpOnly: true, secure: true, sameSite: "Lax" }]);
}

export async function adminAs(context: BrowserContext, adminToken: string): Promise<void> {
  await context.addCookies([{ name: ADMIN_COOKIE, value: adminToken, domain: "localhost", path: "/admin", httpOnly: true, secure: true, sameSite: "Strict" }]);
}

/* ── TOTP (RFC 6238 · SHA-1 · 30초 · 6자리) — lib/admin/totp.ts 와 같은 계산 ── */

function decodeBase32(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of value.toUpperCase().replace(/[^A-Z2-7]/g, "")) bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function totpAt(secret: string, nowMs = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(nowMs / 30_000)));
  const hash = createHmac("sha1", decodeBase32(secret)).update(counter).digest();
  const offset = hash[hash.length - 1]! & 0x0f;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/* ── Server Action 직접 호출 ─────────────────────────────────── */

type ManifestEntry = { filename?: string; exportedName?: string };
let manifest: Record<string, ManifestEntry> | null = null;

export function actionId(filename: string, exportedName: string): string {
  if (!manifest) {
    const file = resolve(__dirname, "../../../.next/server/server-reference-manifest.json");
    manifest = (JSON.parse(readFileSync(file, "utf8")) as { node: Record<string, ManifestEntry> }).node;
  }
  const found = Object.entries(manifest).find(([, entry]) => entry.filename === filename && entry.exportedName === exportedName);
  if (!found) throw new Error(`Server Action 을 빌드 산출물에서 찾지 못했습니다: ${filename}#${exportedName}`);
  return found[0];
}

export type ActionReply = { status: number; redirect: string | null; body: string };

/**
 * `request` 는 행위자 컨텍스트의 것(context.request)을 넘긴다 — 그 컨텍스트의 쿠키가 같이 간다.
 * `path` 는 그 Action 을 쓰는 화면 주소다.
 */
export async function callAction(
  request: APIRequestContext,
  path: string,
  action: { file: string; name: string },
  args: unknown[],
): Promise<ActionReply> {
  const response = await request.post(path, {
    headers: {
      "Next-Action": actionId(action.file, action.name),
      "Content-Type": "text/plain;charset=UTF-8",
      Accept: "text/x-component",
      Origin: BASE_URL,
    },
    data: JSON.stringify(args),
    maxRedirects: 0,
  });
  return { status: response.status(), redirect: response.headers()["x-action-redirect"] ?? null, body: await response.text() };
}

/**
 * Action 이 돌려준 객체(`{ ok, error, ... }`)를 RSC 응답에서 꺼낸다.
 * 리다이렉트로 끝났으면(권한 없음 → /app 등) null 이다 — 그때는 `reply.redirect` 를 본다.
 */
export function actionResult(reply: ActionReply): Record<string, unknown> | null {
  for (const line of reply.body.split("\n")) {
    const json = line.slice(line.indexOf(":") + 1);
    if (!json.startsWith("{")) continue;
    try {
      const value = JSON.parse(json) as Record<string, unknown>;
      if ("ok" in value || "error" in value || "reauth" in value) return value;
    } catch {
      /* RSC 의 다른 줄 */
    }
  }
  return null;
}

export const ACTIONS = {
  saveSettings: { file: "app/app/settings/actions.ts", name: "saveSettingsAction" },
  saveMenu: { file: "app/app/menu/actions.ts", name: "saveMenuAction" },
  toggleSoldOut: { file: "app/app/menu/actions.ts", name: "toggleSoldOutAction" },
  archiveMenu: { file: "app/app/menu/actions.ts", name: "archiveMenuAction" },
  createDevice: { file: "app/app/devices/actions.ts", name: "createDeviceAction" },
  changeDeviceMode: { file: "app/app/devices/actions.ts", name: "changeDeviceModeAction" },
  revokeDevice: { file: "app/app/devices/actions.ts", name: "revokeDeviceAction" },
  createInvite: { file: "app/app/team/actions.ts", name: "createInviteAction" },
  changeRole: { file: "app/app/team/actions.ts", name: "changeRoleAction" },
  changeOrderStatus: { file: "app/app/_actions/operations.ts", name: "changeOrderStatusAction" },
  openBusinessDay: { file: "app/app/_actions/operations.ts", name: "openBusinessDayAction" },
  createKioskOrder: { file: "app/k/cart/actions.ts", name: "createKioskOrderAction" },
  revokeAdminSession: { file: "app/admin/security/actions.ts", name: "revokeSessionAction" },
} as const;
