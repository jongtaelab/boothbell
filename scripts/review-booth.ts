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
 *   npm run review:booth -- --reset   비밀번호를 원래 값으로 되돌리고 모든 로그인 세션을 끊는다
 *
 * ★ DIRECT_URL 은 운영 DB 다. --apply·--pair·--complete·--reset 은 사용자 확인 뒤에만. 모두 심사 부스(EMAIL 의 부스) 행만 바꾼다.
 * ★ 새 부스에만 쓴다. 이미 있는 다른 부스의 행은 읽기(키 확인)만 하고 바꾸지 않는다.
 */
import { existsSync } from "node:fs";
import { randomBytes, randomInt } from "node:crypto";
import postgres from "postgres";
import { hashPassword } from "../lib/auth/password";
import { decrypt, encrypt } from "../lib/crypto";
import { describeDbTarget } from "./lib/target";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const EMAIL = "zaemit@boothbell.com";
const PASSWORD = "zaemit2026"; // 랜딩 안내 창에 공개하는 값이다. 비밀이 아니다.
const BOOTH_NAME = "컴공과 주점 (심사용)";
const PERIOD_END = "2026-09-26T23:59:59+09:00";
const LOCK = "boothbell:review-booth";
const MENU = [
  { name: "떡볶이", price: 5000, image: "tteokbokki", description: "매콤달콤 밀떡볶이" },
  { name: "순대", price: 4000, image: "sundae", description: "찰순대 1인분" },
  { name: "어묵", price: 3000, image: "eomuk", description: "따끈한 국물 어묵 3개" },
  { name: "닭꼬치", price: 3500, image: "skewer", description: "데리야끼 닭꼬치" },
  { name: "콜라", price: 2000, image: "cola", description: "캔 355ml" },
  { name: "레몬에이드", price: 2000, image: "cider", description: "생레몬 에이드" },
] as const;

type Mode = "check" | "apply" | "pair" | "reset" | "complete" | "sync-menu" | "cancel-pair" | "harden";
const args = new Set(process.argv.slice(2));
const completeArg = process.argv.slice(2).find((arg) => arg.startsWith("--complete"));
const mode: Mode = args.has("--apply") ? "apply" : args.has("--pair") ? "pair" : args.has("--reset") ? "reset" : args.has("--sync-menu") ? "sync-menu" : args.has("--cancel-pair") ? "cancel-pair" : args.has("--harden") ? "harden" : completeArg ? "complete" : "check";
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
