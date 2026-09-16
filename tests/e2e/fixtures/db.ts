/**
 * E2E fixture — 소유자 연결(DIRECT_URL)로 부스·계정·기기·관리자를 만들고 지운다.
 *
 * ★ 이 연결은 **준비와 사후 확인에만** 쓴다. 권한 판정은 전부 브라우저 → 앱 서버(boothbell_app 역할)가 한다.
 * ★ 만드는 행은 고정 접두사만 쓴다. 정리도 그 접두사만 지운다.
 *     부스 이름 `E2E-…` · slug `e2e-…` · 이메일 `e2e+…@example.invalid`
 *   계정·세션·기기·메뉴·주문·영업일은 booth 에서 CASCADE 로 지워진다.
 *   감사 로그는 지울 수 없어(append-only 트리거) 남는다 — IP 칸이 `e2e-…` 인 줄들이다.
 * ★ 전화번호·계좌번호는 누가 봐도 가짜인 값만 쓴다.
 */
import { randomBytes, randomInt } from "node:crypto";
import postgres from "postgres";
import { hashPassword } from "../../../lib/auth/password";
import { hashToken, newToken } from "../../../lib/auth/token";
import { hashAdminSecret } from "../../../lib/admin/token";
import { signupCodeHash } from "../../../lib/auth/email-code";
import { encrypt } from "../../../lib/crypto";
import { assertLocalE2eDatabase, loadE2eEnv, runId } from "./env";

loadE2eEnv();

export const BOOTH_PREFIX = "E2E-";
export const SLUG_PREFIX = "e2e-";
export const EMAIL_LIKE = "e2e+%@example.invalid";
export const PASSWORD = "e2e-password-not-secret-1";
/** 가짜 계좌 — 0 과 1 만 쓴다 */
export const FAKE_ACCOUNT_NUMBER = "000-111100-00001";

let client: postgres.Sql | null = null;

export function db(): postgres.Sql {
  if (!client) {
    assertLocalE2eDatabase();
    client = postgres(process.env.DIRECT_URL!, { max: 2, prepare: false, onnotice: () => {} });
  }
  return client;
}

export async function closeDb(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = null;
}

/** 접두사가 붙은 행만 지운다. 다른 테스트·개발 데이터는 건드리지 않는다. */
export async function cleanupE2eData(): Promise<{ booths: number; admins: number }> {
  const sql = db();
  const booths = await sql`
    DELETE FROM booth WHERE (name LIKE ${BOOTH_PREFIX + "%"} AND slug LIKE ${SLUG_PREFIX + "%"})
      -- 가입 화면으로 만든 부스는 slug 를 앱이 정한다(bb-…) — e2e 이메일의 계정으로 찾는다 (2026-09-16 D-092)
      OR id IN (SELECT booth_id FROM account WHERE email LIKE ${EMAIL_LIKE})
    RETURNING id`;
  await sql`DELETE FROM signup_challenge WHERE email LIKE ${EMAIL_LIKE}`;
  const admins = await sql`DELETE FROM super_admin WHERE email LIKE ${EMAIL_LIKE} RETURNING id`;
  return { booths: booths.length, admins: admins.length };
}

let passwordHash: Promise<string> | null = null;
const sharedHash = () => (passwordHash ??= hashPassword(PASSWORD));

export function seoulToday(): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" }).format(new Date());
}

export type Entitlement = "active" | "expired" | "pilot" | "none";
export type SeedAccount = { id: string; email: string; role: "owner" | "staff"; sessionToken: string };
export type SeedKiosk = { id: string; name: string; mode: "order" | "display"; token: string | null; pairingCode: string | null };
export type SeedMenu = { id: string; name: string; price: number };
export type SeedBooth = {
  id: string;
  key: string;
  name: string;
  owner: SeedAccount;
  staff: SeedAccount | null;
  unverified: SeedAccount | null;
  kiosks: Record<string, SeedKiosk>;
  menu: SeedMenu[];
  dayId: string | null;
  orders: { id: string; queueNumber: number; kioskId: string | null }[];
};

export type BoothOptions = {
  /** 한 실행 안에서 부스를 구분하는 짧은 이름 (A · B · S …) */
  key: string;
  status?: "setup" | "active";
  entitlement?: Entitlement;
  payment?: boolean;
  menu?: { name: string; price: number }[];
  openDay?: boolean;
  /** 주문 처리 단계 (기본 3) */
  orderSteps?: 1 | 2 | 3;
  staff?: boolean;
  unverifiedStaff?: boolean;
  /** paired = 토큰 발급 끝 · code = 5분짜리 연결 코드만 */
  kiosks?: { name: string; mode: "order" | "display"; state: "paired" | "code" }[];
  /** 결제 대기 주문 (대기번호 900 번대 — 키오스크 주문 번호와 겹치지 않게) */
  pendingOrders?: { kiosk?: string; menuIndex?: number; method?: "cash" | "transfer" }[];
};

export const e2eEmail = (key: string, who: string) => `e2e+${runId()}-${key.toLowerCase()}-${who}@example.invalid`;
export const e2eIp = () => `e2e-${runId()}`;

async function uniquePairingCode(sql: postgres.Sql): Promise<string> {
  for (let i = 0; i < 20; i += 1) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const [row] = await sql`SELECT 1 FROM kiosk WHERE pairing_code = ${code}`;
    if (!row) return code;
  }
  throw new Error("연결 코드를 만들지 못했습니다");
}

export async function seedBooth(options: BoothOptions): Promise<SeedBooth> {
  const sql = db();
  const run = runId();
  // 실패한 describe 의 beforeAll 은 새 워커에서 다시 돈다 — 같은 실행 안에서도 이름이 겹치지 않게 짧은 무작위 꼬리를 붙인다
  const key = `${options.key}${randomBytes(2).toString("hex")}`;
  const name = `${BOOTH_PREFIX}${run}-${key}`;
  const slug = `${SLUG_PREFIX}${run}-${key.toLowerCase()}`;
  const hash = await sharedHash();
  const entitlement = options.entitlement ?? "active";
  const status = options.status ?? "active";

  return sql.begin(async (tx) => {
    const [booth] = await tx<{ id: string }[]>`
      INSERT INTO booth (name, slug, status, is_demo, demo_expires_at, account_holder, bank_name, account_number_enc, notify_enabled, order_steps)
      VALUES (${name}, ${slug}, ${status}, ${entitlement === "pilot"},
        ${entitlement === "pilot" ? new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) : null},
        ${options.payment ? "이투이" : null}, ${options.payment ? "테스트은행" : null},
        ${options.payment ? encrypt(FAKE_ACCOUNT_NUMBER) : null}, false, ${options.orderSteps ?? 3})
      RETURNING id`;
    const boothId = booth!.id;

    if (entitlement === "active") {
      await tx`INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider)
        VALUES (${boothId}, 'festival', 'active', now() - interval '1 day', now() + interval '2 days', 'manual')`;
    } else if (entitlement === "expired") {
      await tx`INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider)
        VALUES (${boothId}, 'festival', 'expired', now() - interval '5 days', now() - interval '1 day', 'manual')`;
    }

    const account = async (who: string, role: "owner" | "staff", verified: boolean): Promise<SeedAccount> => {
      const email = e2eEmail(key, who);
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO account (booth_id, email, password_hash, role, name, email_verified)
        VALUES (${boothId}, ${email}, ${hash}, ${role}, ${`E2E ${key} ${who}`}, ${verified}) RETURNING id`;
      const token = newToken();
      await tx`INSERT INTO session (booth_id, account_id, token_hash, expires_at, ip, user_agent)
        VALUES (${boothId}, ${row!.id}, ${hashToken(token)}, now() + interval '1 day', ${e2eIp()}, 'e2e-seed')`;
      return { id: row!.id, email, role, sessionToken: token };
    };

    const owner = await account("owner", "owner", true);
    const staff = options.staff ? await account("staff", "staff", true) : null;
    const unverified = options.unverifiedStaff ? await account("unverified", "staff", false) : null;

    const menu: SeedMenu[] = [];
    for (const [index, item] of (options.menu ?? []).entries()) {
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO menu_item (booth_id, name, price, sort_order) VALUES (${boothId}, ${item.name}, ${item.price}, ${index}) RETURNING id`;
      menu.push({ id: row!.id, ...item });
    }

    const kiosks: Record<string, SeedKiosk> = {};
    for (const device of options.kiosks ?? []) {
      if (device.state === "paired") {
        const token = newToken();
        const [row] = await tx<{ id: string }[]>`
          INSERT INTO kiosk (booth_id, name, mode, token_hash, paired_at, last_seen)
          VALUES (${boothId}, ${device.name}, ${device.mode}, ${hashToken(token)}, now(), now()) RETURNING id`;
        kiosks[device.name] = { id: row!.id, name: device.name, mode: device.mode, token, pairingCode: null };
      } else {
        const code = await uniquePairingCode(sql);
        const [row] = await tx<{ id: string }[]>`
          INSERT INTO kiosk (booth_id, name, mode, pairing_code, pairing_expires)
          VALUES (${boothId}, ${device.name}, ${device.mode}, ${code}, now() + interval '5 minutes') RETURNING id`;
        kiosks[device.name] = { id: row!.id, name: device.name, mode: device.mode, token: null, pairingCode: code };
      }
    }

    let dayId: string | null = null;
    const serviceDate = seoulToday();
    if (options.openDay) {
      const [day] = await tx<{ id: string }[]>`
        INSERT INTO business_day (booth_id, service_date, opened_by, opening_cash)
        VALUES (${boothId}, ${serviceDate}, ${owner.id}, 0) RETURNING id`;
      dayId = day!.id;
    }

    const orders: SeedBooth["orders"] = [];
    for (const [index, spec] of (options.pendingOrders ?? []).entries()) {
      if (!dayId) throw new Error("주문을 넣으려면 openDay 가 필요합니다");
      const item = menu[spec.menuIndex ?? 0];
      if (!item) throw new Error("주문에 넣을 메뉴가 없습니다");
      const queueNumber = 900 + index;
      const kioskId = spec.kiosk ? kiosks[spec.kiosk]?.id ?? null : null;
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO "order" (booth_id, kiosk_id, service_date, queue_number, total_amount, status, idempotency_key, payment_method)
        VALUES (${boothId}, ${kioskId}, ${serviceDate}, ${queueNumber}, ${item.price}, 'PENDING',
          ${`e2e-seed-${randomBytes(8).toString("hex")}`}, ${spec.method ?? "cash"}) RETURNING id`;
      await tx`INSERT INTO order_item (booth_id, order_id, menu_item_id, name_snapshot, price_snapshot, quantity, subtotal)
        VALUES (${boothId}, ${row!.id}, ${item.id}, ${item.name}, ${item.price}, 1, ${item.price})`;
      orders.push({ id: row!.id, queueNumber, kioskId });
    }

    return { id: boothId, key, name, owner, staff, unverified, kiosks, menu, dayId, orders };
  });
}

/**
 * 부스 한 곳의 변경 가능한 상태 전부 — 거부된 요청 앞뒤로 떠서 **바뀐 것이 0** 인지 비교한다.
 * 감사 로그 개수도 넣는다 (거부된 요청은 감사 기록도 남기지 않아야 한다).
 */
export async function boothFingerprint(boothId: string): Promise<string> {
  const sql = db();
  const [booth] = await sql`SELECT name, status, account_holder, bank_name, account_number_enc, order_steps, list_mode, page_size, notify_enabled FROM booth WHERE id = ${boothId}`;
  const accounts = await sql`SELECT id, email, role, email_verified FROM account WHERE booth_id = ${boothId} ORDER BY id`;
  const sessions = await sql`SELECT id, revoked_at FROM session WHERE booth_id = ${boothId} ORDER BY id`;
  const menu = await sql`SELECT id, name, price, description, is_sold_out, is_active, sort_order FROM menu_item WHERE booth_id = ${boothId} ORDER BY id`;
  const kiosks = await sql`SELECT id, name, mode, pairing_code, revoked_at, token_hash IS NOT NULL AS paired FROM kiosk WHERE booth_id = ${boothId} ORDER BY id`;
  const orders = await sql`SELECT id, status, payment_method, cash_received, refund_amount, refund_done FROM "order" WHERE booth_id = ${boothId} ORDER BY id`;
  const days = await sql`SELECT id, closed_at, opening_cash FROM business_day WHERE booth_id = ${boothId} ORDER BY id`;
  const invites = await sql`SELECT count(*)::int AS n FROM team_invite WHERE booth_id = ${boothId}`;
  const subs = await sql`SELECT id, status, period_end FROM subscription WHERE booth_id = ${boothId} ORDER BY id`;
  const audit = await sql`SELECT count(*)::int AS n FROM audit_log WHERE booth_id = ${boothId}`;
  return JSON.stringify({ booth, accounts, sessions, menu, kiosks, orders, days, invites, subs, audit });
}

export async function auditActions(boothId: string): Promise<string[]> {
  const rows = await db()<{ action: string }[]>`SELECT action FROM audit_log WHERE booth_id = ${boothId} ORDER BY created_at`;
  return rows.map((row) => row.action);
}

/** 만료된 세션 — 쿠키는 남아 있지만 서버는 거부해야 한다 */
export async function seedExpiredSession(boothId: string, accountId: string): Promise<string> {
  const token = newToken();
  await db()`INSERT INTO session (booth_id, account_id, token_hash, expires_at, ip, user_agent)
    VALUES (${boothId}, ${accountId}, ${hashToken(token)}, now() - interval '1 minute', ${e2eIp()}, 'e2e-seed-expired')`;
  return token;
}

/* ── 슈퍼어드민 ──────────────────────────────────────────────── */

export type SeedAdmin = { id: string; email: string; password: string };

export async function seedAdmin(): Promise<SeedAdmin> {
  const email = `e2e+${runId()}-admin-${randomBytes(2).toString("hex")}@example.invalid`;
  const [row] = await db()<{ id: string }[]>`
    INSERT INTO super_admin (email, password_hash)
    VALUES (${email}, ${await sharedHash()}) RETURNING id`;
  return { id: row!.id, email, password: PASSWORD };
}

/**
 * 1단계를 통과해 대기 중인 이메일 코드를 **아는 값으로 바꾼다** (2026-09-16 · D-091).
 *
 * 브라우저 테스트는 메일을 받을 수 없다. 대신 서버가 저장했을 것과 **같은 방식**으로
 * (그 challenge 의 해시 + 코드를 HMAC) 코드 해시를 덮어쓴다 — 운영 코드에 테스트용 갈림길을
 * 만들지 않고 진짜 2단계 흐름을 그대로 지난다. 메일은 한 통도 나가지 않는다.
 */
export async function plantAdminEmailCode(adminId: string, code: string): Promise<void> {
  const [row] = await db()<{ challenge_hash: string }[]>`
    SELECT challenge_hash FROM admin_email_challenge
    WHERE admin_id = ${adminId} AND purpose = 'login' AND used_at IS NULL AND revoked_at IS NULL
      AND expires_at > now()
    ORDER BY created_at DESC LIMIT 1`;
  if (!row) throw new Error("대기 중인 이메일 코드가 없습니다 — 1단계를 먼저 지나세요");
  await db()`UPDATE admin_email_challenge SET code_hash = ${hashAdminSecret(`${row.challenge_hash}:${code}`, "email_code")}
    WHERE challenge_hash = ${row.challenge_hash}`;
}

/** 가입 코드도 같은 방식으로 심는다 (2026-09-16 · D-092 · lib/auth/email-code.ts signupCodeHash). */
export async function plantSignupCode(email: string, code: string): Promise<void> {
  const [row] = await db()<{ challenge_hash: string }[]>`
    SELECT challenge_hash FROM signup_challenge
    WHERE email = ${email} AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC LIMIT 1`;
  if (!row) throw new Error("대기 중인 가입 코드가 없습니다 — 코드 받기를 먼저 누르세요");
  await db()`UPDATE signup_challenge SET code_hash = ${signupCodeHash(row.challenge_hash, code)}
    WHERE challenge_hash = ${row.challenge_hash}`;
}

/** 복구 코드 한 개를 심는다 — 메일이 막혔을 때의 비상구를 브라우저에서 확인하기 위해. */
export async function seedRecoveryCode(adminId: string): Promise<string> {
  const code = randomBytes(10).toString("hex").toUpperCase().match(/.{4}/g)!.join("-");
  await db()`INSERT INTO admin_recovery_code (admin_id, code_hash)
    VALUES (${adminId}, ${hashAdminSecret(code.replace(/-/g, ""), "recovery")})`;
  return code;
}

/** 다른 기기에서 로그인한 관리자 세션을 흉내 낸다 (폐기 UI 대상) */
export async function seedAdminSession(adminId: string, userAgent: string): Promise<{ id: string; token: string }> {
  const token = randomBytes(32).toString("base64url");
  const [row] = await db()<{ id: string }[]>`
    INSERT INTO admin_session (admin_id, token_hash, expires_at, ip, user_agent)
    VALUES (${adminId}, ${hashAdminSecret(token, "session")}, now() + interval '1 hour', ${e2eIp()}, ${userAgent}) RETURNING id`;
  return { id: row!.id, token };
}
