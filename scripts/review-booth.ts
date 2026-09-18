/**
 * 공모전 심사용 공유 부스 — 사람이 직접 실행한다. 앱은 절대 부르지 않는다.
 *
 * 로그인 정보가 랜딩에 공개되는 부스다. 위험 동작은 SHARED_REVIEW_BOOTH_IDS 로 막는다 (lib/policy/shared-review.ts).
 * 설계: claude/in-progress/2026-09-18_공모전_심사용_계정_안내창/02_설계.md §4.3
 *
 *   npm run review:booth              확인만 — 전부 실행한 뒤 ROLLBACK (기본)
 *   npm run review:booth -- --apply   새 부스·계정·메뉴·이용권·영업일을 한 트랜잭션으로 만든다
 *   npm run review:booth -- --pair    주문 기기 연결 코드(5분) 발급 → /k/pair#code=… 로 연결 (--display 면 호출 화면)
 *   npm run review:booth -- --complete=6  결제 대기 주문 중 오래된 것부터 완료 처리 — 리포트 매출용. 최신 4건은 심사위원 몫으로 남긴다
 *   npm run review:booth -- --sync-menu  이 부스 메뉴 이름·설명·가격을 위 MENU 로 맞춘다(이미지로 짝지음). 지난 주문 줄의 이름도 함께 바꾼다
 *   npm run review:booth -- --cancel-pair  아직 연결 안 된 연결 코드를 취소하고, 연결된 기기 목록을 보여 준다
 *   npm run review:booth -- --harden     문자 알림 끄기 — 공개 계정이라 나중에 문자 기능을 켜도 이 부스로는 실제 문자·전화번호 저장이 없게
 *   npm run review:booth -- --daily=12  하루 한 번(사용자가 요청할 때만): 지난 영업일 마감 → 오늘 영업 시작 → 오늘 주문 N건 → 일부 진행 (--dry 면 확인 후 ROLLBACK)
 *   npm run review:booth -- --extend  이 부스 수동 이용권 종료를 PERIOD_END 로 늘린다 (--dry 면 확인 후 ROLLBACK)
 *   npm run review:booth -- --reset   비밀번호를 원래 값으로 되돌리고 모든 로그인 세션을 끊는다
 *
 * ★ DIRECT_URL 은 운영 DB 다. --apply·--pair·--complete·--reset 은 사용자 확인 뒤에만. 모두 심사 부스(EMAIL 의 부스) 행만 바꾼다.
 * ★ 새 부스에만 쓴다. 이미 있는 다른 부스의 행은 읽기(키 확인)만 하고 바꾸지 않는다.
 */
import { existsSync } from "node:fs";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import postgres from "postgres";
import { hashPassword } from "../lib/auth/password";
import { decrypt, encrypt } from "../lib/crypto";
import { describeDbTarget } from "./lib/target";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const EMAIL = "zaemit@boothbell.com";
const PASSWORD = "zaemit2026"; // 랜딩 안내 창에 공개하는 값이다. 비밀이 아니다.
const BOOTH_NAME = "컴공과 주점 (심사용)";
const PERIOD_END = "2026-09-30T23:59:59+09:00"; // 발표가 09-25 → 09-29(추석)로 밀려 09-26 에서 늘렸다. 기존 부스는 --extend
const LOCK = "boothbell:review-booth";
const MENU = [
  { name: "떡볶이", price: 5000, image: "tteokbokki", description: "매콤달콤 밀떡볶이" },
  { name: "순대", price: 4000, image: "sundae", description: "찰순대 1인분" },
  { name: "어묵", price: 3000, image: "eomuk", description: "따끈한 국물 어묵 3개" },
  { name: "닭꼬치", price: 3500, image: "skewer", description: "데리야끼 닭꼬치" },
  { name: "콜라", price: 2000, image: "cola", description: "캔 355ml" },
  { name: "레몬에이드", price: 2000, image: "cider", description: "생레몬 에이드" },
] as const;

type Mode = "check" | "apply" | "pair" | "reset" | "complete" | "sync-menu" | "cancel-pair" | "harden" | "extend" | "daily";
const args = new Set(process.argv.slice(2));
const completeArg = process.argv.slice(2).find((arg) => arg.startsWith("--complete"));
const dailyArg = process.argv.slice(2).find((arg) => arg.startsWith("--daily"));
const mode: Mode = args.has("--apply") ? "apply" : args.has("--pair") ? "pair" : args.has("--reset") ? "reset" : args.has("--sync-menu") ? "sync-menu" : args.has("--cancel-pair") ? "cancel-pair" : args.has("--harden") ? "harden" : args.has("--extend") ? "extend" : dailyArg ? "daily" : completeArg ? "complete" : "check";
const KEEP_PENDING = 4; // 심사위원이 입금 확인부터 직접 눌러 볼 주문

class Rollback extends Error {}

const seoulDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

async function main() {
  const url = process.env.DIRECT_URL;
  if (!url) throw new Error("DIRECT_URL 이 없습니다");
  for (const item of MENU) {
    if (!existsSync(`public/illustrations/food/${item.image}.webp`)) throw new Error(`이미지 없음: ${item.image}`);
  }
  console.log(`대상 DB: ${describeDbTarget(url)} · 모드: ${mode}`);
  const passwordHash = mode === "apply" || mode === "check" || mode === "reset" ? await hashPassword(PASSWORD) : "";
  const sql = postgres(url, { max: 1, prepare: false });
  try {
    if (mode === "check" || mode === "apply") await create(sql, passwordHash, mode === "apply");
    else if (mode === "pair") await pair(sql, args.has("--display") ? "display" : "order");
    else if (mode === "sync-menu") await syncMenu(sql);
    else if (mode === "cancel-pair") await cancelPair(sql);
    else if (mode === "harden") await harden(sql);
    else if (mode === "extend") await extend(sql);
    else if (mode === "daily") await daily(sql, Number(dailyArg!.split("=")[1] ?? 12));
    else if (mode === "complete") await complete(sql, Number(completeArg!.split("=")[1] ?? 6));
    else await reset(sql, passwordHash);
  } finally {
    await sql.end();
  }
}

/** 계좌번호 암호화 키가 운영과 같은지 — 운영에서 저장된 기존 암호문을 이 키로 풀어 본다. 다르면 손님 화면에 계좌가 깨진다. */
async function assertSameEncryptionKey(tx: postgres.TransactionSql) {
  const rows = await tx<{ enc: string }[]>`SELECT account_number_enc AS enc FROM booth WHERE account_number_enc IS NOT NULL ORDER BY created_at DESC LIMIT 20`;
  if (!rows.length) throw new Error("비교할 기존 계좌 암호문이 없어 ENCRYPTION_KEY 가 운영과 같은지 확인할 수 없습니다");
  const ok = rows.some((row) => { try { decrypt(row.enc); return true; } catch { return false; } });
  if (!ok) throw new Error("로컬 ENCRYPTION_KEY 로 운영 계좌 암호문을 풀 수 없습니다 — 키가 다릅니다. 중단합니다");
  console.log(`✓ ENCRYPTION_KEY 확인 (기존 암호문 ${rows.length}건 중 복호화 성공)`);
}

async function create(sql: postgres.Sql, passwordHash: string, commit: boolean) {
  try {
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK}, 0))`;
      const taken = await tx`SELECT booth_id FROM account WHERE lower(email) = ${EMAIL} LIMIT 1`;
      if (taken.length) throw new Error(`${EMAIL} 계정이 이미 있습니다 (부스 ${taken[0]!.booth_id}). 다시 만들지 않습니다 — 복구는 --reset`);
      await assertSameEncryptionKey(tx);

      const [b] = await tx<{ id: string }[]>`
        INSERT INTO booth (name, slug, status, account_holder, bank_name, account_number_enc, order_steps, notify_enabled, event_kind, event_name)
        VALUES (${BOOTH_NAME}, ${`bb-${randomBytes(5).toString("hex")}`}, 'active', '심사용 예시', '예시은행', ${encrypt("000-0000-0000")}, 3, false, 'other', '재밋 AI 웹사이트 공모전 심사')
        RETURNING id`;
      const boothId = b!.id;
      const [a] = await tx<{ id: string }[]>`
        INSERT INTO account (booth_id, email, password_hash, role, name, email_verified)
        VALUES (${boothId}, ${EMAIL}, ${passwordHash}, 'owner', '심사위원', true)
        RETURNING id`;
      const accountId = a!.id;
      for (const [i, item] of MENU.entries()) {
        await tx`INSERT INTO menu_item (booth_id, name, price, description, image_url, sort_order)
          VALUES (${boothId}, ${item.name}, ${item.price}, ${item.description}, ${`/illustrations/food/${item.image}.webp`}, ${i})`;
      }
      const [s] = await tx<{ id: string }[]>`
        INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider)
        VALUES (${boothId}, 'support', 'active', now(), ${PERIOD_END}, 'manual')
        RETURNING id`;
      await tx`INSERT INTO business_day (booth_id, service_date, opened_by, opening_cash)
        VALUES (${boothId}, ${seoulDate()}, ${accountId}, 50000)`;
      await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, after, reason)
        VALUES (${boothId}, 'system', 'review_booth.created', 'booth', ${boothId},
          ${tx.json({ email: EMAIL, subscriptionId: s!.id, periodEnd: PERIOD_END, menu: MENU.length })}, '공모전 심사용 공유 부스 (scripts/review-booth.ts)')`;

      console.log(`✓ 부스 ${boothId}\n✓ 계정 ${EMAIL} (소유자)\n✓ 메뉴 ${MENU.length}개 · 이미지 경로 포함\n✓ 수동 이용권 support ~ ${PERIOD_END}\n✓ 영업일 ${seoulDate()} 열림 (시작 현금 50,000원)`);
      if (!commit) throw new Rollback();
      console.log(`\n저장했습니다. Vercel 환경변수에 넣을 값:\nSHARED_REVIEW_BOOTH_IDS=${boothId}`);
    });
  } catch (error) {
    if (error instanceof Rollback) { console.log("\n확인만 했습니다 — 모두 되돌렸습니다(ROLLBACK). 저장하려면 --apply"); return; }
    throw error;
  }
}

async function reviewBooth(tx: postgres.TransactionSql) {
  const [row] = await tx<{ booth_id: string; id: string }[]>`SELECT booth_id, id FROM account WHERE lower(email) = ${EMAIL} LIMIT 1`;
  if (!row) throw new Error(`${EMAIL} 계정이 없습니다. 먼저 --apply`);
  return { boothId: row.booth_id, accountId: row.id };
}

/** lib/db/repo/kiosk.ts createPairing 과 같은 규칙 — 미연결 대기 코드는 하나만 둔다. */
async function pair(sql: postgres.Sql, kioskMode: "order" | "display") {
  await sql.begin(async (tx) => {
    const { boothId } = await reviewBooth(tx);
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`boothbell:pair:${boothId}`}, 0))`;
    await tx`UPDATE kiosk SET revoked_at = now(), pairing_code = NULL, pairing_expires = NULL
      WHERE booth_id = ${boothId} AND revoked_at IS NULL AND paired_at IS NULL AND token_hash IS NULL`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const clash = await tx`SELECT 1 FROM kiosk WHERE pairing_code = ${code} AND revoked_at IS NULL LIMIT 1`;
      if (clash.length) continue;
      await tx`INSERT INTO kiosk (booth_id, name, mode, pairing_code, pairing_expires)
        VALUES (${boothId}, ${kioskMode === "order" ? "심사용 주문 태블릿" : "심사용 호출 화면"}, ${kioskMode}, ${code}, now() + interval '5 minutes')`;
      console.log(`연결 코드 ${code} (5분) → https://boothbell.com/k/pair#code=${code}`);
      return;
    }
    throw new Error("연결 코드를 만들지 못했습니다");
  });
}

/**
 * 리포트는 완료(COMPLETED) 주문만 매출로 센다. 앱의 완료 처리(lib/db/repo/orders.ts changeStatus)와 같은 칸을 채운다:
 * paid_at · completed_at · called_at(호출 화면 표시) · 현금이면 cash_received · change_amount. 감사 로그도 남긴다.
 * 이 부스의 열린 영업일 주문만, 결제 대기(PENDING)만 바꾼다. 최신 KEEP_PENDING 건은 남긴다.
 */
async function complete(sql: postgres.Sql, requested: number) {
  if (!Number.isInteger(requested) || requested < 1 || requested > 30) throw new Error("--complete=N 은 1~30");
  await sql.begin(async (tx) => {
    const { boothId } = await reviewBooth(tx);
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK}, 0))`;
    const [day] = await tx<{ service_date: string }[]>`SELECT service_date::text FROM business_day WHERE booth_id = ${boothId} AND closed_at IS NULL LIMIT 1`;
    if (!day) throw new Error("열린 영업일이 없습니다");
    const pending = await tx<{ id: string; queue_number: number; total_amount: number; payment_method: string }[]>`
      SELECT id, queue_number, total_amount, payment_method FROM "order"
      WHERE booth_id = ${boothId} AND service_date = ${day.service_date} AND status = 'PENDING'
      ORDER BY created_at ASC FOR UPDATE`;
    const targets = pending.slice(0, Math.max(0, Math.min(requested, pending.length - KEEP_PENDING)));
    if (!targets.length) throw new Error(`완료할 주문이 없습니다 (결제 대기 ${pending.length}건 · 최신 ${KEEP_PENDING}건은 남김)`);
    for (const [i, o] of targets.entries()) {
      const cash = o.payment_method === "cash";
      const received = cash ? Math.ceil(o.total_amount / 10000) * 10000 : null;
      // 오래된 주문일수록 조금 더 이른 시각 — 호출 화면에는 최근 5분 안의 완료만 뜬다
      const at = `${(targets.length - i) * 2} minutes`;
      await tx`UPDATE "order" SET status = 'COMPLETED',
          paid_at = now() - ${at}::interval - interval '3 minutes', completed_at = now() - ${at}::interval, called_at = now() - ${at}::interval,
          cash_received = ${received}, change_amount = ${received === null ? null : received - o.total_amount}
        WHERE id = ${o.id} AND booth_id = ${boothId} AND status = 'PENDING'`;
      await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, before, after, reason)
        VALUES (${boothId}, 'system', 'order.status_changed', 'order', ${o.id}, ${tx.json({ status: "PENDING" })}, ${tx.json({ status: "COMPLETED" })}, '공모전 심사 부스 샘플 매출 (scripts/review-booth.ts)')`;
      console.log(`✓ ${o.queue_number}번 ${o.total_amount.toLocaleString("ko-KR")}원 ${cash ? `현금 ${received!.toLocaleString("ko-KR")}원 받음` : "이체"} → 완료`);
    }
    console.log(`완료 ${targets.length}건 · 결제 대기 ${pending.length - targets.length}건 남김`);
  });
}

const MIN = 60_000;
const kstAt = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+09:00`);
const pick = <T,>(list: readonly T[]) => list[randomInt(0, list.length)]!;

/**
 * 심사 기간 하루치 영업 — 자동 실행 없이 사용자가 요청할 때만 돌린다 (2026-09-18 결정: 06_자동_영업_계획.md → B).
 *
 * 1) 열린 영업일이 오늘 이전이면 앱 마감과 같은 규칙으로 닫는다:
 *    결제 확인·조리 중 → 완료, 결제 대기 → "마감 미결제" 취소, 예상 시재 = 센 현금.
 *    마감 시각은 그날 23:30(아직 안 지났으면 지금 직전) — 미래 시각을 쓰지 않는다.
 * 2) 오늘 영업을 연다(오늘 10:00, 지금이 그보다 이르면 30분 전).
 * 3) 오늘 주문 N건을 영업 시작부터 지금 사이에 흩어 넣고(앱 createOrder 와 같은 칸·대기번호 규칙),
 *    최신 KEEP_PENDING 건은 결제 대기, 그다음 2건 조리 중, 1건 결제 확인, 나머지 완료로 둔다.
 * 모든 시각은 과거다. 이 부스 행만 바꾼다.
 */
async function daily(sql: postgres.Sql, requested: number) {
  if (!Number.isInteger(requested) || requested < 1 || requested > 40) throw new Error("--daily=N 은 1~40");
  // --as-of 는 --dry 와 함께만 — 날짜가 바뀌는 경로(전날 마감)를 미리 시험해 보는 용도. 저장 경로에서는 실제 시각만 쓴다
  const asOf = process.argv.slice(2).find((arg) => arg.startsWith("--as-of="))?.slice("--as-of=".length);
  if (asOf && !args.has("--dry")) throw new Error("--as-of 는 --dry 와 함께만 쓸 수 있습니다");
  const now = asOf ? new Date(`${asOf.replace(" ", "T")}:00+09:00`) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error("--as-of 형식: YYYY-MM-DDTHH:MM (한국 시각)");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
  await sql.begin(async (tx) => {
    const { boothId, accountId } = await reviewBooth(tx);
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK}, 0))`;
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:intake:' || ${boothId}, 0))`;
    const [b] = await tx<{ status: string; period_end: Date | null }[]>`
      SELECT b.status, (SELECT s.period_end FROM subscription s WHERE s.booth_id = b.id ORDER BY s.created_at DESC LIMIT 1) AS period_end
      FROM booth b WHERE b.id = ${boothId}`;
    if (b?.status !== "active") throw new Error("심사 부스가 active 가 아닙니다");
    if (!b.period_end || b.period_end <= now) throw new Error("이용권 기간이 끝났습니다 — 심사 종료 후에는 실행하지 않습니다");

    let [open] = await tx<{ id: string; service_date: string; opened_at: Date; opening_cash: number }[]>`
      SELECT id, service_date::text, opened_at, opening_cash FROM business_day WHERE booth_id = ${boothId} AND closed_at IS NULL LIMIT 1`;
    let closedAt: Date | null = null;
    if (open && open.service_date < today) {
      const planned = kstAt(open.service_date, "23:30");
      closedAt = planned < new Date(now.getTime() - 10 * MIN) ? planned : new Date(now.getTime() - 10 * MIN);
      const finishing = await tx`UPDATE "order" SET status = 'COMPLETED',
          completed_at = GREATEST(created_at + interval '8 minutes', ${closedAt}::timestamptz - interval '20 minutes'),
          called_at = GREATEST(created_at + interval '8 minutes', ${closedAt}::timestamptz - interval '20 minutes')
        WHERE booth_id = ${boothId} AND service_date = ${open.service_date} AND status IN ('PAID', 'PREPARING') RETURNING id`;
      const cancelled = await tx`UPDATE "order" SET status = 'CANCELLED', cancel_reason = '마감 미결제', cancelled_at = ${closedAt}
        WHERE booth_id = ${boothId} AND service_date = ${open.service_date} AND status = 'PENDING' RETURNING id`;
      const [cash] = await tx<{ sales: number; refunds: number }[]>`
        SELECT coalesce(sum(cash_received - change_amount) FILTER (WHERE status IN ('PAID','PREPARING','COMPLETED')), 0)::int AS sales,
               coalesce(sum(refund_amount) FILTER (WHERE status = 'CANCELLED' AND refund_done), 0)::int AS refunds
        FROM "order" WHERE booth_id = ${boothId} AND service_date = ${open.service_date} AND payment_method = 'cash'`;
      const expected = open.opening_cash + cash!.sales - cash!.refunds;
      await tx`UPDATE business_day SET closed_at = ${closedAt}, closed_by = ${accountId}, counted_cash = ${expected},
          expected_cash = ${expected}, phone_purge_at = ${closedAt}::timestamptz + interval '7 days'
        WHERE id = ${open.id} AND closed_at IS NULL`;
      await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, before, after, reason)
        VALUES (${boothId}, 'system', 'business_day.closed', 'business_day', ${open.id}, ${tx.json({ status: "open" })},
          ${tx.json({ status: "closed", completed: finishing.length, cancelledPending: cancelled.length, expectedCash: expected })}, '심사 부스 하루 영업 (scripts/review-booth.ts --daily)')`;
      console.log(`✓ ${open.service_date} 마감 — 완료 처리 ${finishing.length}건 · 결제 대기 취소 ${cancelled.length}건 · 시재 ${expected.toLocaleString("ko-KR")}원`);
      open = undefined;
    }
    if (!open) {
      let openedAt = now.getTime() >= kstAt(today, "10:30").getTime() ? kstAt(today, "10:00") : new Date(now.getTime() - 30 * MIN);
      if (closedAt && openedAt <= closedAt) openedAt = new Date(closedAt.getTime() + MIN);
      const [row] = await tx<{ id: string; service_date: string; opened_at: Date; opening_cash: number }[]>`
        INSERT INTO business_day (booth_id, service_date, opened_at, opened_by, opening_cash)
        VALUES (${boothId}, ${today}, ${openedAt}, ${accountId}, 50000)
        RETURNING id, service_date::text, opened_at, opening_cash`;
      open = row!;
      await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, after, reason)
        VALUES (${boothId}, 'system', 'business_day.opened', 'business_day', ${open.id}, ${tx.json({ serviceDate: today, openingCash: 50000 })}, '심사 부스 하루 영업 (scripts/review-booth.ts --daily)')`;
      console.log(`✓ ${today} 영업 시작 (시작 현금 50,000원)`);
    }

    const menu = await tx<{ id: string; name: string; price: number }[]>`
      SELECT id, name, price FROM menu_item WHERE booth_id = ${boothId} AND is_active AND NOT is_sold_out ORDER BY sort_order`;
    if (!menu.length) throw new Error("판매 중인 메뉴가 없습니다");
    const [k] = await tx<{ id: string }[]>`SELECT id FROM kiosk WHERE booth_id = ${boothId}
      ORDER BY (revoked_at IS NULL AND paired_at IS NOT NULL AND mode = 'order') DESC, created_at DESC LIMIT 1`;

    const from = open.opened_at.getTime() + 10 * MIN;
    const to = now.getTime() - 3 * MIN;
    if (to <= from) throw new Error("영업 시작 직후라 주문 시각을 과거로 둘 수 없습니다. 잠시 뒤 다시 실행하세요");
    const step = (to - from) / requested;
    const created: { id: string; queue: number; total: number; cash: boolean; at: number }[] = [];
    for (let i = 0; i < requested; i++) {
      const at = Math.round(from + step * i + randomInt(0, Math.max(1, Math.floor(step * 0.6))));
      const kinds = Math.min(menu.length, randomInt(1, 4));
      const chosen = new Set<(typeof menu)[number]>();
      while (chosen.size < kinds) chosen.add(pick(menu));
      const lines = [...chosen].map((m) => ({ ...m, quantity: randomInt(1, 3) }));
      const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
      const cash = randomInt(0, 10) >= 7;
      const [q] = await tx<{ last_number: number }[]>`
        INSERT INTO queue_counter (booth_id, service_date, last_number) VALUES (${boothId}, ${today}, 1)
        ON CONFLICT (booth_id, service_date) DO UPDATE SET last_number = CASE WHEN queue_counter.last_number >= 999 THEN 1 ELSE queue_counter.last_number + 1 END
        RETURNING last_number`;
      const [o] = await tx<{ id: string }[]>`
        INSERT INTO "order" (booth_id, kiosk_id, service_date, queue_number, total_amount, status, idempotency_key, payment_method, created_at)
        VALUES (${boothId}, ${k?.id ?? null}, ${today}, ${q!.last_number}, ${total}, 'PENDING', ${randomUUID()}, ${cash ? "cash" : "transfer"}, ${new Date(at)})
        RETURNING id`;
      for (const l of lines) {
        await tx`INSERT INTO order_item (booth_id, order_id, menu_item_id, name_snapshot, price_snapshot, quantity, subtotal)
          VALUES (${boothId}, ${o!.id}, ${l.id}, ${l.name}, ${l.price}, ${l.quantity}, ${l.price * l.quantity})`;
      }
      created.push({ id: o!.id, queue: q!.last_number, total, cash, at });
    }

    // 최신 KEEP_PENDING 건 결제 대기 · 그다음 2건 조리 중 · 1건 결제 확인 · 나머지 완료
    const byAge = [...created].sort((a, b) => a.at - b.at);
    const keep = Math.min(KEEP_PENDING, byAge.length);
    const rest = byAge.slice(0, byAge.length - keep);
    const tail = [...rest].reverse();
    const target = new Map<string, "PAID" | "PREPARING" | "COMPLETED">();
    tail.forEach((o, i) => target.set(o.id, i < 2 ? "PREPARING" : i < 3 ? "PAID" : "COMPLETED"));
    let sales = 0;
    for (const o of rest) {
      const to2 = target.get(o.id)!;
      const paidAt = Math.min(o.at + randomInt(2, 7) * MIN, now.getTime() - 2 * MIN);
      const doneAt = Math.min(paidAt + randomInt(6, 16) * MIN, now.getTime() - MIN);
      const received = o.cash ? Math.ceil(o.total / 10000) * 10000 : null;
      await tx`UPDATE "order" SET status = ${to2}, paid_at = ${new Date(paidAt)},
          cash_received = ${received}, change_amount = ${received === null ? null : received - o.total},
          completed_at = ${to2 === "COMPLETED" ? new Date(doneAt) : null}, called_at = ${to2 === "COMPLETED" ? new Date(doneAt) : null}
        WHERE id = ${o.id} AND booth_id = ${boothId} AND status = 'PENDING'`;
      if (to2 === "COMPLETED") sales += o.total;
    }
    await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, after, reason)
      VALUES (${boothId}, 'system', 'review_booth.daily', 'business_day', ${open.id},
        ${tx.json({ serviceDate: today, orders: created.length, completedSales: sales })}, '심사 부스 하루 영업 (scripts/review-booth.ts --daily)')`;
    const count = (s: string) => [...target.values()].filter((v) => v === s).length;
    console.log(`✓ ${today} 주문 ${created.length}건 (대기번호 ${created[0]!.queue}~${created.at(-1)!.queue}) · 완료 ${count("COMPLETED")} · 조리 중 ${count("PREPARING")} · 결제 확인 ${count("PAID")} · 결제 대기 ${keep}`);
    console.log(`✓ 이번에 더한 완료 매출 ${sales.toLocaleString("ko-KR")}원`);
    if (args.has("--dry")) throw new Rollback();
  }).catch((error) => {
    if (error instanceof Rollback) { console.log("\n확인만 했습니다(--dry) — 모두 되돌렸습니다(ROLLBACK)."); return; }
    throw error;
  });
}

/** 설정 저장이 잠겨 앱에서 끌 수 없는 값을 이 부스에서만 안전한 쪽으로 둔다. */
async function harden(sql: postgres.Sql) {
  await sql.begin(async (tx) => {
    const { boothId } = await reviewBooth(tx);
    const [row] = await tx<{ notify_enabled: boolean }[]>`SELECT notify_enabled FROM booth WHERE id = ${boothId}`;
    if (row?.notify_enabled) {
      await tx`UPDATE booth SET notify_enabled = false WHERE id = ${boothId}`;
      await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, before, after, reason)
        VALUES (${boothId}, 'system', 'booth.settings_updated', 'booth', ${boothId}, ${tx.json({ notifyEnabled: true })}, ${tx.json({ notifyEnabled: false })}, '공모전 심사 부스 문자 알림 끄기 (scripts/review-booth.ts)')`;
    }
    console.log(`✓ 문자 알림 ${row?.notify_enabled ? "켜짐 → 꺼짐" : "이미 꺼짐"}`);
  });
}

/** 이 부스의 수동 이용권 종료만 PERIOD_END 로 늘린다. 줄이지는 않는다. 다른 부스·다른 이용권은 건드리지 않는다. */
async function extend(sql: postgres.Sql) {
  try {
    await sql.begin(async (tx) => {
      const { boothId } = await reviewBooth(tx);
      const rows = await tx<{ id: string; status: string; period_end: Date }[]>`
        SELECT id, status, period_end FROM subscription
        WHERE booth_id = ${boothId} AND provider = 'manual' AND plan = 'support'
        ORDER BY period_end DESC`;
      if (rows.length !== 1) throw new Error(`수동 이용권이 ${rows.length}개입니다 — 1개일 때만 늘립니다`);
      const sub = rows[0]!;
      if (sub.period_end >= new Date(PERIOD_END)) { console.log(`✓ 이미 ${sub.period_end.toISOString()} 까지입니다 — 바꾸지 않습니다`); return; }
      await tx`UPDATE subscription SET period_end = ${PERIOD_END}, status = 'active' WHERE id = ${sub.id} AND booth_id = ${boothId}`;
      await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, before, after, reason)
        VALUES (${boothId}, 'system', 'review_booth.extended', 'subscription', ${sub.id},
          ${tx.json({ periodEnd: sub.period_end.toISOString(), status: sub.status })}, ${tx.json({ periodEnd: PERIOD_END, status: "active" })},
          '공모전 발표일 09-29 로 변경 — 심사 부스 이용권 연장 (scripts/review-booth.ts)')`;
      console.log(`✓ 이용권 ${sub.id}
  ${sub.period_end.toISOString()} (${sub.status}) → ${PERIOD_END} (active)`);
      if (args.has("--dry")) throw new Rollback();
    });
  } catch (error) {
    if (error instanceof Rollback) { console.log("\n확인만 했습니다 — 되돌렸습니다(ROLLBACK). 저장하려면 --dry 없이"); return; }
    throw error;
  }
}

/** 발급만 하고 연결하지 않은 코드를 없앤다(lib/db/repo/kiosk.ts createPairing 의 취소 규칙과 같다). 연결된 기기는 건드리지 않는다. */
async function cancelPair(sql: postgres.Sql) {
  await sql.begin(async (tx) => {
    const { boothId } = await reviewBooth(tx);
    const cancelled = await tx<{ name: string; mode: string }[]>`UPDATE kiosk SET revoked_at = now(), pairing_code = NULL, pairing_expires = NULL
      WHERE booth_id = ${boothId} AND revoked_at IS NULL AND paired_at IS NULL AND token_hash IS NULL RETURNING name, mode`;
    const paired = await tx<{ name: string; mode: string }[]>`SELECT name, mode FROM kiosk WHERE booth_id = ${boothId} AND revoked_at IS NULL AND paired_at IS NOT NULL ORDER BY created_at`;
    console.log(`취소한 대기 코드 ${cancelled.length}개${cancelled.map((k) => ` · ${k.name}`).join("")}`);
    console.log(`연결된 기기 ${paired.length}대${paired.map((k) => ` · ${k.name}(${k.mode})`).join("")}`);
  });
}

/** 심사 부스 전용 — 가격이 같은 줄만 이름을 바꾸므로 지난 주문 금액은 그대로다. */
async function syncMenu(sql: postgres.Sql) {
  await sql.begin(async (tx) => {
    const { boothId } = await reviewBooth(tx);
    for (const item of MENU) {
      const image = `/illustrations/food/${item.image}.webp`;
      const [before] = await tx<{ id: string; name: string; price: number }[]>`
        SELECT id, name, price FROM menu_item WHERE booth_id = ${boothId} AND image_url = ${image} AND is_active LIMIT 1`;
      if (!before) { console.log(`- ${item.name}: 이미지가 같은 메뉴 없음, 건너뜀`); continue; }
      if (before.name === item.name) continue;
      if (before.price !== item.price) throw new Error(`${before.name} → ${item.name}: 가격이 달라 지난 주문과 맞지 않습니다. 중단`);
      await tx`UPDATE menu_item SET name = ${item.name}, description = ${item.description} WHERE id = ${before.id}`;
      const lines = await tx`UPDATE order_item SET name_snapshot = ${item.name}
        WHERE booth_id = ${boothId} AND menu_item_id = ${before.id} AND name_snapshot = ${before.name} RETURNING id`;
      await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, before, after, reason)
        VALUES (${boothId}, 'system', 'menu.updated', 'menu_item', ${before.id}, ${tx.json({ name: before.name })}, ${tx.json({ name: item.name, orderLines: lines.length })}, '공모전 심사 부스 메뉴 이름 변경 (scripts/review-booth.ts)')`;
      console.log(`✓ ${before.name} → ${item.name} · 지난 주문 줄 ${lines.length}개`);
    }
  });
}

async function reset(sql: postgres.Sql, passwordHash: string) {
  await sql.begin(async (tx) => {
    const { boothId, accountId } = await reviewBooth(tx);
    await tx`UPDATE account SET password_hash = ${passwordHash}, role = 'owner', email_verified = true WHERE id = ${accountId}`;
    const revoked = await tx`UPDATE session SET revoked_at = now() WHERE account_id = ${accountId} AND revoked_at IS NULL RETURNING id`;
    await tx`INSERT INTO audit_log (booth_id, actor_type, action, target_type, target_id, after, reason)
      VALUES (${boothId}, 'system', 'review_booth.reset', 'account', ${accountId}, ${tx.json({ revokedSessions: revoked.length })}, '공모전 심사용 공유 계정 복구')`;
    console.log(`✓ 비밀번호 원래 값 · 소유자 · 세션 ${revoked.length}개 종료`);
  });
}

main().catch((error) => {
  // DB 오류 원문에는 접속 정보·값이 섞일 수 있다. 우리가 던진 문구만 그대로 보여 준다.
  const message = error instanceof Error && !/postgres|password|connect/i.test(error.message) ? error.message : "DB 작업 실패 — 접속 정보·마이그레이션 상태를 확인하세요";
  console.error(`중단: ${message}`);
  process.exitCode = 1;
});
