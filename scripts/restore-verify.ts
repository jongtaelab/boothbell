/**
 * 복원본 검사 · 삭제 재적용 — `npm run restore:verify -- --snapshot <snap.json> --ledger <ledger.json> [--apply]`
 *
 * DIRECT_URL 은 **격리해서 새로 복원한 DB** 여야 한다. 서비스 중인 DB 에 쓰면 안 된다 (10-operations.md §3.6).
 *
 *  1. 저장소 SQL 과 적용 이력 대조 · 정책 수 · RLS/FORCE · 앱 역할 BYPASSRLS         (DR-05)
 *  2. 재적용 전 건수·합계를 백업 직전 스냅숏과 대조                                  (DR-06)
 *  3. --apply 일 때만: 삭제 원장의 탈퇴 부스·계정 삭제 · 감사 로그 비식별 · 파기한 부스의 운영 데이터 삭제 ·
 *     기한 지난 전화번호 파기 — 한 트랜잭션                                           (DR-03 · DR-04)
 *  4. 재적용 뒤: 원장 대상 0행 · 기한 지난 전화번호 0 · 정합성 7종 0                    (DR-03 · DR-04 · DR-07)
 *  5. 걸린 시간(ms) — RTO 기록용                                                     (DR-09)
 *
 * ★ --apply 는 두 가지를 요구한다
 *   RESTORE_TARGET_CONFIRM   = 이 스크립트가 출력하는 대상 문자열과 정확히 같게 (예: "Supabase abcd…" · "localhost:5432/restore")
 *   RESTORE_FORBIDDEN_TARGETS 에 운영 대상(쉼표 구분)을 넣어 두면 그 대상에서는 항상 거부
 * ★ 출력은 숫자·테이블 이름뿐이다. 모든 검사를 통과해야 종료 코드 0.
 */
import { existsSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { INTEGRITY_QUERIES, PURGE_EXPIRED_PHONES } from "../lib/db/integrity-queries";
import { dataSnapshot, migrationReport, securityProblems, securityReport, snapshotDiff, type DataSnapshot } from "./lib/db-checks";
import { describeDbTarget } from "./lib/target";
import type { DeletionLedger } from "./backup-tools";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const dialect = new PgDialect();
const run = (sql: postgres.Sql, q: SQL) => {
  const { sql: text, params } = dialect.sqlToQuery(q);
  return sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export type RestoreReport = {
  target: string;
  ok: boolean;
  problems: string[];
  snapshotDiff: Record<string, [unknown, unknown]> | null;
  applied: null | { booths: number; accounts: number; auditRedacted: number; purgedBoothOrders: number; phonesPurged: number };
  after: { ledgerBoothsRemaining: number; ledgerAccountsRemaining: number; integrityViolations: { check: number; count: number }[] };
  elapsedMs: number;
};

async function main() {
  const startedAt = Date.now();
  const url = process.env.DIRECT_URL;
  if (!url) throw new Error("DIRECT_URL 필요");
  const target = describeDbTarget(url);
  const apply = process.argv.includes("--apply");
  const snapshotPath = arg("--snapshot");
  const ledgerPath = arg("--ledger");
  if (!ledgerPath) throw new Error("사용법: --ledger <ledger.json> [--snapshot <snap.json>] [--apply]");

  const forbidden = (process.env.RESTORE_FORBIDDEN_TARGETS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (forbidden.includes(target)) throw new Error(`거부: ${target} 는 RESTORE_FORBIDDEN_TARGETS 에 있는 대상입니다`);
  if (apply && process.env.RESTORE_TARGET_CONFIRM !== target) {
    throw new Error(`거부: --apply 는 RESTORE_TARGET_CONFIRM="${target}" 가 필요합니다 (격리된 복원 DB 인지 확인)`);
  }

  const ledger = JSON.parse(readFileSync(ledgerPath, "utf8")) as DeletionLedger;
  const snapshot = snapshotPath ? (JSON.parse(readFileSync(snapshotPath, "utf8")) as DataSnapshot & { takenAt?: string; target?: string }) : null;
  const boothIds = [...new Set([...ledger.withdrawals.filter((w) => w.scope === "booth").map((w) => w.boothId)])];
  const accountIds = [...new Set(ledger.withdrawals.filter((w) => w.scope === "account").map((w) => w.accountId))];
  const purgedBoothIds = [...new Set(ledger.purgedBooths.map((p) => p.boothId))];

  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  const problems: string[] = [];
  let diff: RestoreReport["snapshotDiff"] = null;
  let applied: RestoreReport["applied"] = null;
  try {
    const migrations = await migrationReport(sql);
    if (!migrations.journal) problems.push("적용 이력 테이블이 없다 — 복원이 불완전하다");
    if (migrations.pending.length) problems.push(`복원본에 반영 안 된 SQL: ${migrations.pending.join(", ")} (복원 뒤 npm run db:setup)`);
    if (migrations.changed.length) problems.push(`복원본과 저장소가 다른 SQL: ${migrations.changed.join(", ")}`);
    problems.push(...securityProblems(await securityReport(sql)));

    if (snapshot) {
      const { takenAt: _takenAt, target: _target, ...expected } = snapshot;
      void _takenAt; void _target;
      diff = snapshotDiff(expected as DataSnapshot, await dataSnapshot(sql));
      if (Object.keys(diff).length) problems.push(`백업 직전 스냅숏과 다르다: ${Object.keys(diff).join(", ")}`);
    }

    if (apply) {
      applied = await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.actor_type', 'system', true), set_config('app.audit_redaction', 'on', true)`;
        let auditRedacted = 0;
        for (const w of ledger.withdrawals) {
          const whole = w.scope === "booth";
          const rows = await tx`UPDATE audit_log SET
              actor_id = CASE WHEN actor_id = ${w.accountId}::uuid OR ${whole} THEN NULL ELSE actor_id END,
              target_id = NULL, before = NULL, after = NULL, reason = NULL, ip = NULL, user_agent = NULL
            WHERE (actor_id = ${w.accountId}::uuid OR (${whole} AND booth_id = ${w.boothId}::uuid))
              AND (actor_id IS NOT NULL OR target_id IS NOT NULL OR before IS NOT NULL OR after IS NOT NULL OR reason IS NOT NULL OR ip IS NOT NULL OR user_agent IS NOT NULL)
            RETURNING id`;
          auditRedacted += rows.length;
        }
        const booths = boothIds.length ? (await tx`DELETE FROM booth WHERE id IN ${tx(boothIds)} RETURNING id`).length : 0;
        const accounts = accountIds.length ? (await tx`DELETE FROM account WHERE id IN ${tx(accountIds)} RETURNING id`).length : 0;
        let purgedBoothOrders = 0;
        if (purgedBoothIds.length) {
          purgedBoothOrders = (await tx`DELETE FROM "order" WHERE booth_id IN ${tx(purgedBoothIds)} RETURNING id`).length;
          await tx`DELETE FROM business_day WHERE booth_id IN ${tx(purgedBoothIds)}`;
          await tx`UPDATE booth SET account_holder = NULL, bank_name = NULL, account_number_enc = NULL WHERE id IN ${tx(purgedBoothIds)}`;
        }
        const phonesPurged = (await run(tx as unknown as postgres.Sql, PURGE_EXPIRED_PHONES)).length;
        return { booths, accounts, auditRedacted, purgedBoothOrders, phonesPurged };
      });
    }

    const [remaining] = await sql<{ booths: number; accounts: number }[]>`SELECT
      (SELECT count(*) FROM booth WHERE id = ANY(${boothIds}::uuid[]))::int AS booths,
      (SELECT count(*) FROM account WHERE id = ANY(${accountIds}::uuid[]))::int AS accounts`;
    const integrityViolations: { check: number; count: number }[] = [];
    for (const { check, q } of INTEGRITY_QUERIES) {
      const count = (await run(sql, q)).length;
      if (count > 0) integrityViolations.push({ check, count });
    }
    if (apply) {
      if (remaining!.booths > 0 || remaining!.accounts > 0) problems.push(`삭제 원장 대상이 남아 있다: 부스 ${remaining!.booths} · 계정 ${remaining!.accounts}`);
      if (integrityViolations.length) problems.push(`정합성 위반: ${integrityViolations.map((v) => `#${v.check}×${v.count}`).join(", ")}`);
    }

    const report: RestoreReport = {
      target,
      ok: problems.length === 0,
      problems,
      snapshotDiff: diff,
      applied,
      after: { ledgerBoothsRemaining: remaining!.booths, ledgerAccountsRemaining: remaining!.accounts, integrityViolations },
      elapsedMs: Date.now() - startedAt,
    };
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
    if (!apply && (remaining!.booths > 0 || remaining!.accounts > 0)) {
      console.error("⚠️ 삭제 원장 대상이 아직 복원본에 있다 — 서비스로 승격하기 전에 --apply 로 재적용한다");
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  const known = error instanceof Error && /^(거부|사용법|DIRECT_URL 필요)/.test(error.message);
  console.error(known ? (error as Error).message : "복원 검사 실패. DIRECT_URL·파일 경로를 확인하세요. (원인은 DB 로그에서)");
  process.exitCode = 1;
});
