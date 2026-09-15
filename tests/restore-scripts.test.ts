/**
 * 백업·복구 도구 (운영 검증 D) — 2026-09-15
 *
 * 순수 판정은 DB 없이, 복원 리허설은 **이 테스트가 만든 빈 DB 두 개**에서 실제 스크립트를 실행해 본다.
 * CI 의 pg_dump 버전이 서버와 다를 수 있어 "백업" 은 CREATE DATABASE … TEMPLATE 복사로 대신한다
 * (pg_dump/pg_restore 경로는 로컬 리허설로 확인 — 10-operations.md §3.6).
 * → 05_수용_시나리오.md §4 DR-01 ~ DR-07
 */
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allowDdl, hasOwnerDatabase, loadEnvLocal } from "./helpers/env";
import { EXPECTED_POLICIES, compareMigrations, migrationChecksum, onceMigrations } from "../scripts/lib/migrations";
import { securityProblems, snapshotDiff, type DataSnapshot } from "../scripts/lib/db-checks";

loadEnvLocal();

describe("복구 도구 — 순수 판정", () => {
  it("기대 정책 수는 0001_rls.sql 의 CREATE POLICY 개수와 같다", () => {
    const count = (readFileSync("drizzle/0001_rls.sql", "utf8").match(/^CREATE POLICY/gm) ?? []).length;
    expect(EXPECTED_POLICIES).toBe(count);
  });

  it("적용 이력 대조: 안 반영된 파일 · 반영 뒤 바뀐 파일", () => {
    const [first, second, ...rest] = onceMigrations();
    const recorded = [
      { name: first!, checksum: migrationChecksum(first!), kind: "applied" },
      { name: second!, checksum: "0".repeat(64), kind: "applied" },
    ];
    expect(compareMigrations(recorded)).toEqual({ pending: rest, changed: [second] });
  });

  it("격리 설정 문제를 빠짐없이 문장으로 만든다", () => {
    expect(securityProblems({ policies: EXPECTED_POLICIES, expectedPolicies: EXPECTED_POLICIES, tablesWithoutPolicy: [], rlsOff: [], forceMissing: [], appRole: { exists: true, bypassRls: false, superuser: false }, appRoleMissingSelect: [] })).toEqual([]);
    const bad = securityProblems({ policies: 1, expectedPolicies: 85, tablesWithoutPolicy: ["a"], rlsOff: ["b"], forceMissing: ["c"], appRole: { exists: true, bypassRls: true, superuser: true }, appRoleMissingSelect: ["ops_alert"] });
    expect(bad).toHaveLength(7);
    expect(bad.at(-1)).toContain("읽을 수 없는 테이블: ops_alert");
    expect(securityProblems({ policies: 85, expectedPolicies: 85, tablesWithoutPolicy: [], rlsOff: [], forceMissing: [], appRole: { exists: false, bypassRls: null, superuser: null }, appRoleMissingSelect: [] })[0]).toContain("boothbell_app 이 없다");
  });

  it("스냅숏 대조는 다른 항목만 [기대, 실제] 로", () => {
    const base: DataSnapshot = { booths: 2, accounts: 2, orders: 251, orderItems: 251, businessDays: 3, completedRevenue: 853000, auditLogs: 1, latestMigration: "0014_ops_retention.sql" };
    expect(snapshotDiff(base, { ...base })).toEqual({});
    expect(snapshotDiff(base, { ...base, orders: 250, completedRevenue: 850000 })).toEqual({ orders: [251, 250], completedRevenue: [853000, 850000] });
  });
});

describe.skipIf(!hasOwnerDatabase() || !allowDdl())("복원 리허설 — 빈 DB 에서 실제 스크립트 실행", { timeout: 180_000 }, () => {
  const tag = randomUUID().replace(/-/g, "").slice(0, 10);
  const source = `bb_restore_src_${tag}`;
  const restored = `bb_restore_dst_${tag}`;
  const boothKeep = randomUUID(), boothGone = randomUUID(), ownerGone = randomUUID(), kioskKeep = randomUUID();
  let admin: postgres.Sql;
  let work: string;
  const urlFor = (db: string) => { const u = new URL(process.env.DIRECT_URL!); u.pathname = `/${db}`; return u.toString(); };
  const target = (db: string) => { const u = new URL(process.env.DIRECT_URL!); return `${u.hostname}:${u.port || "5432"}/${db}`; };

  function tool(script: string, db: string, args: string[], extra: Record<string, string> = {}) {
    const env: NodeJS.ProcessEnv = { NODE_ENV: "test", PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", DIRECT_URL: urlFor(db), DATABASE_URL: urlFor(db), ...extra };
    const out = spawnSync(join(process.cwd(), "node_modules/.bin/tsx"), [script, ...args], { env, encoding: "utf8" });
    return { code: out.status, stdout: out.stdout, stderr: out.stderr };
  }

  beforeAll(async () => {
    admin = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE DATABASE ${source}`);
    expect(tool("scripts/db-setup.ts", source, [], { APP_DB_PASSWORD: "restore-test-app-password-000" }).code).toBe(0);
    const src = postgres(urlFor(source), { max: 1, prepare: false, onnotice: () => {} });
    await src`INSERT INTO booth (id, name, slug, status) VALUES (${boothKeep}, '유지', ${`keep-${tag}`}, 'active'), (${boothGone}, '탈퇴', ${`gone-${tag}`}, 'active')`;
    await src`INSERT INTO account (id, booth_id, email, password_hash, role, name) VALUES (${ownerGone}, ${boothGone}, ${`gone-${tag}@example.invalid`}, 'h', 'owner', '탈퇴')`;
    await src`INSERT INTO kiosk (id, booth_id, name, mode, token_hash, paired_at) VALUES (${kioskKeep}, ${boothKeep}, '주문기', 'order', ${`k-${tag}`}, now())`;
    await src`INSERT INTO business_day (booth_id, service_date, closed_at, phone_purge_at) VALUES (${boothKeep}, '2026-08-01', now() - interval '20 days', now() - interval '13 days')`;
    await src`INSERT INTO business_day (booth_id, service_date) VALUES (${boothGone}, '2026-09-14')`;
    await src`INSERT INTO "order" (booth_id, kiosk_id, service_date, queue_number, total_amount, idempotency_key, status, phone_enc)
      VALUES (${boothKeep}, ${kioskKeep}, '2026-08-01', 1, 3000, ${`o1-${tag}`}, 'COMPLETED', 'enc-fake-expired-phone')`;
    await src`INSERT INTO "order" (booth_id, service_date, queue_number, total_amount, idempotency_key, status) VALUES (${boothGone}, '2026-09-14', 1, 5000, ${`o2-${tag}`}, 'COMPLETED')`;
    await src`INSERT INTO order_item (booth_id, order_id, name_snapshot, price_snapshot, quantity, subtotal) SELECT booth_id, id, '떡볶이', total_amount, 1, total_amount FROM "order"`;
    await src`INSERT INTO audit_log (booth_id, actor_type, actor_id, action, target_type, ip) VALUES (${boothGone}, 'account', ${ownerGone}, 'menu.created', 'menu_item', '203.0.113.9')`;
    await src.end({ timeout: 5 });
    work = mkdtempSync(join(tmpdir(), "bb-restore-"));
  });

  afterAll(async () => {
    if (admin) {
      await admin.unsafe(`DROP DATABASE IF EXISTS ${restored} WITH (FORCE)`);
      await admin.unsafe(`DROP DATABASE IF EXISTS ${source} WITH (FORCE)`);
      await admin.end({ timeout: 5 });
    }
    if (work) rmSync(work, { recursive: true, force: true });
  });

  it("DR-01 · DR-02 ~ DR-07 스냅숏 → 백업 → 백업 뒤 탈퇴 → 격리 복원 → 검사 → 재적용", async () => {
    // 백업 직전 스냅숏 (0600, 숫자만)
    const snap = join(work, "snapshot.json");
    const snapped = tool("scripts/backup-tools.ts", source, ["snapshot", snap]);
    expect(snapped.code, snapped.stderr).toBe(0);
    expect(statSync(snap).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(snap, "utf8"))).toMatchObject({ booths: 2, orders: 2, completedRevenue: 8000 });
    expect(readFileSync(snap, "utf8")).not.toContain("example.invalid");
    // 같은 파일에 다시 쓰지 않는다
    expect(tool("scripts/backup-tools.ts", source, ["snapshot", snap]).code).toBe(1);

    // "백업" — 원본을 그대로 복사한 새 DB (원본에 연결이 없어야 TEMPLATE 복사가 된다)
    await admin.unsafe(`CREATE DATABASE ${restored} TEMPLATE ${source}`);

    // 백업 뒤 원본에서 부스 탈퇴 완료 → 삭제 원장 내보내기
    const src = postgres(urlFor(source), { max: 1, prepare: false, onnotice: () => {} });
    await src`INSERT INTO withdrawal_request (scope, mode, status, account_id, booth_id, previous_booth_status, purge_at, idempotency_key, completed_at)
      VALUES ('booth', 'immediate', 'completed', ${ownerGone}, ${boothGone}, 'active', now(), ${`wd-${tag}`}, now())`;
    await src`DELETE FROM booth WHERE id = ${boothGone}`;
    await src.end({ timeout: 5 });
    const ledger = join(work, "ledger.json");
    expect(tool("scripts/backup-tools.ts", source, ["ledger", ledger]).code).toBe(0);
    const ledgerJson = JSON.parse(readFileSync(ledger, "utf8"));
    expect(ledgerJson.withdrawals).toEqual([expect.objectContaining({ scope: "booth", boothId: boothGone, accountId: ownerGone })]);
    expect(readFileSync(ledger, "utf8")).not.toContain("example.invalid");

    // DR-01 덤프 무결성 — 한 바이트라도 바뀌면 복원 전에 거부
    const dump = join(work, "backup.dump");
    writeFileSync(dump, "pretend dump bytes ".repeat(500));
    expect(tool("scripts/backup-tools.ts", source, ["manifest", dump]).code).toBe(0);
    expect(tool("scripts/backup-tools.ts", source, ["verify", dump]).code).toBe(0);
    writeFileSync(dump, "pretend dump bytes ".repeat(499) + "pretend dump bytez ");
    const tampered = tool("scripts/backup-tools.ts", source, ["verify", dump]);
    expect(tampered.code).toBe(1);
    expect(tampered.stderr).toContain("복원하지 않습니다");

    // DR-05 · DR-06 재적용 전 검사 — 스냅숏과 같고, 탈퇴 부스·기한 지난 번호가 복원본에 되살아나 있다
    const before = tool("scripts/restore-verify.ts", restored, ["--snapshot", snap, "--ledger", ledger]);
    expect(before.code, before.stdout + before.stderr).toBe(0);
    const beforeReport = JSON.parse(before.stdout);
    expect(beforeReport).toMatchObject({ ok: true, snapshotDiff: {}, applied: null, after: { ledgerBoothsRemaining: 1 } });
    expect(beforeReport.after.integrityViolations).toEqual([{ check: 6, count: 1 }]);

    // --apply 는 확인 문자열 없이·금지 대상에서 거부
    expect(tool("scripts/restore-verify.ts", restored, ["--ledger", ledger, "--apply"]).stderr).toContain("RESTORE_TARGET_CONFIRM");
    const forbidden = tool("scripts/restore-verify.ts", restored, ["--ledger", ledger, "--apply"], { RESTORE_TARGET_CONFIRM: target(restored), RESTORE_FORBIDDEN_TARGETS: `x, ${target(restored)}` });
    expect(forbidden.code).toBe(1);
    expect(forbidden.stderr).toContain("RESTORE_FORBIDDEN_TARGETS");

    // DR-03 · DR-04 · DR-07 재적용
    const applied = tool("scripts/restore-verify.ts", restored, ["--ledger", ledger, "--apply"], { RESTORE_TARGET_CONFIRM: target(restored) });
    expect(applied.code, applied.stdout + applied.stderr).toBe(0);
    const report = JSON.parse(applied.stdout);
    expect(report).toMatchObject({ ok: true, applied: { booths: 1, auditRedacted: 1, phonesPurged: 1 }, after: { ledgerBoothsRemaining: 0, integrityViolations: [] } });
    expect(typeof report.elapsedMs).toBe("number");

    const dst = postgres(urlFor(restored), { max: 1, prepare: false, onnotice: () => {} });
    const [state] = await dst<{ booths: number; phones: number; ip: number; revenue: number }[]>`SELECT
      (SELECT count(*) FROM booth WHERE id IN (${boothKeep}, ${boothGone}))::int AS booths,
      (SELECT count(*) FROM "order" WHERE phone_enc IS NOT NULL)::int AS phones,
      (SELECT count(*) FROM audit_log WHERE booth_id = ${boothGone} AND (ip IS NOT NULL OR actor_id IS NOT NULL))::int AS ip,
      (SELECT COALESCE(sum(total_amount), 0) FROM "order" WHERE status = 'COMPLETED')::int AS revenue`;
    await dst.end({ timeout: 5 });
    expect(state).toEqual({ booths: 1, phones: 0, ip: 0, revenue: 3000 });

    // 다시 돌려도 같은 결과 (멱등)
    const again = tool("scripts/restore-verify.ts", restored, ["--ledger", ledger, "--apply"], { RESTORE_TARGET_CONFIRM: target(restored) });
    expect(JSON.parse(again.stdout)).toMatchObject({ ok: true, applied: { booths: 0, auditRedacted: 0, phonesPurged: 0 } });

    // 배포 게이트용 db:status — 복원본은 저장소와 일치
    const status = tool("scripts/db-status.ts", restored, []);
    expect(status.code, status.stdout).toBe(0);
    expect(status.stdout).toContain("저장소와 일치");
  });

  it("db:status 는 격리 설정이 빠지면 실패한다", async () => {
    const dst = postgres(urlFor(restored), { max: 1, prepare: false, onnotice: () => {} });
    await dst.unsafe("ALTER TABLE kiosk NO FORCE ROW LEVEL SECURITY");
    await dst.end({ timeout: 5 });
    const status = tool("scripts/db-status.ts", restored, []);
    expect(status.code).toBe(1);
    expect(status.stdout).toContain("FORCE RLS 빠진 테이블: kiosk");
  });
});
