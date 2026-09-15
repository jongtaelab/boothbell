/**
 * 읽기 전용 DB 검사 — db:status(배포 전 게이트)와 restore-verify(복원본 검사)가 같은 판정을 쓴다.
 * 소유자 연결(postgres.js)을 받는다. 쓰지 않는다.
 */
import type postgres from "postgres";
import { EXPECTED_POLICIES, compareMigrations, type RecordedMigration } from "./migrations";

export type SecurityReport = {
  policies: number;
  expectedPolicies: number;
  tablesWithoutPolicy: string[];
  rlsOff: string[];
  forceMissing: string[];
  appRole: { exists: boolean; bypassRls: boolean | null; superuser: boolean | null };
  /** 앱 역할이 SELECT 할 수 없는 테이블 (schema_migration 제외) — 권한 누락이면 그 테이블 기능이 통째로 고장 난다 */
  appRoleMissingSelect: string[];
};

export async function securityReport(sql: postgres.Sql): Promise<SecurityReport> {
  const [policyRow] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_policies WHERE schemaname = 'public'`;
  const policies = policyRow?.n ?? 0;
  const withoutPolicy = await sql<{ t: string }[]>`
    SELECT t.tablename AS t FROM pg_tables t WHERE t.schemaname = 'public'
      AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = t.tablename) ORDER BY 1`;
  const rlsOff = await sql<{ t: string }[]>`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity ORDER BY 1`;
  const forceMissing = await sql<{ t: string }[]>`
    SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relforcerowsecurity ORDER BY 1`;
  const [role] = await sql<{ rolbypassrls: boolean; rolsuper: boolean }[]>`SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'boothbell_app'`;
  // db:role 과 같은 검사 — 빈 DB 에서 새 테이블이 기본 권한보다 먼저 만들어지면 빠진다 (2026-09-15 0014 에서 실제로 겪음)
  const missingSelect = role ? await sql<{ t: string }[]>`
    SELECT t.tablename AS t FROM pg_tables t
    WHERE t.schemaname = 'public' AND t.tablename <> 'schema_migration'
      AND NOT has_table_privilege('boothbell_app', format('%I.%I', t.schemaname, t.tablename), 'SELECT') ORDER BY 1` : [];
  return {
    appRoleMissingSelect: missingSelect.map((r) => r.t),
    policies,
    expectedPolicies: EXPECTED_POLICIES,
    tablesWithoutPolicy: withoutPolicy.map((r) => r.t),
    rlsOff: rlsOff.map((r) => r.t),
    forceMissing: forceMissing.map((r) => r.t),
    appRole: { exists: Boolean(role), bypassRls: role ? role.rolbypassrls : null, superuser: role ? role.rolsuper : null },
  };
}

export function securityProblems(r: SecurityReport): string[] {
  const out: string[] = [];
  if (r.policies !== r.expectedPolicies) out.push(`정책 수 ${r.policies} ≠ 기대 ${r.expectedPolicies}`);
  if (r.tablesWithoutPolicy.length) out.push(`정책 없는 테이블: ${r.tablesWithoutPolicy.join(", ")}`);
  if (r.rlsOff.length) out.push(`RLS 꺼진 테이블: ${r.rlsOff.join(", ")}`);
  if (r.forceMissing.length) out.push(`FORCE RLS 빠진 테이블: ${r.forceMissing.join(", ")}`);
  if (!r.appRole.exists) out.push("앱 역할 boothbell_app 이 없다 (npm run db:role)");
  if (r.appRole.bypassRls) out.push("앱 역할 boothbell_app 에 BYPASSRLS 가 켜져 있다 — 격리 무효");
  if (r.appRole.superuser) out.push("앱 역할 boothbell_app 이 superuser 다 — 격리 무효");
  if (r.appRoleMissingSelect.length) out.push(`앱 역할이 읽을 수 없는 테이블: ${r.appRoleMissingSelect.join(", ")} (0002_app_role.sql 에 GRANT)`);
  return out;
}

export async function migrationReport(sql: postgres.Sql): Promise<{ journal: boolean; pending: string[]; changed: string[] }> {
  const [journal] = await sql<{ exists: boolean }[]>`SELECT to_regclass('public.schema_migration') IS NOT NULL AS exists`;
  if (!journal?.exists) return { journal: false, pending: [], changed: [] };
  const recorded = await sql<RecordedMigration[]>`SELECT name, checksum, kind FROM schema_migration`;
  return { journal: true, ...compareMigrations(recorded) };
}

/** 복원 대조용 건수·합계 — 개인정보 없이 숫자만 */
export type DataSnapshot = {
  booths: number;
  accounts: number;
  orders: number;
  orderItems: number;
  businessDays: number;
  completedRevenue: number;
  auditLogs: number;
  latestMigration: string | null;
};

export async function dataSnapshot(sql: postgres.Sql): Promise<DataSnapshot> {
  const [row] = await sql<Record<string, number | string | null>[]>`SELECT
    (SELECT count(*) FROM booth)::int AS booths,
    (SELECT count(*) FROM account)::int AS accounts,
    (SELECT count(*) FROM "order")::int AS orders,
    (SELECT count(*) FROM order_item)::int AS order_items,
    (SELECT count(*) FROM business_day)::int AS business_days,
    (SELECT COALESCE(sum(total_amount), 0) FROM "order" WHERE status = 'COMPLETED')::bigint AS completed_revenue,
    (SELECT count(*) FROM audit_log)::int AS audit_logs,
    (SELECT max(name) FROM schema_migration WHERE name ~ '^[0-9]{4}_') AS latest_migration`;
  return {
    booths: Number(row!.booths),
    accounts: Number(row!.accounts),
    orders: Number(row!.orders),
    orderItems: Number(row!.order_items),
    businessDays: Number(row!.business_days),
    completedRevenue: Number(row!.completed_revenue),
    auditLogs: Number(row!.audit_logs),
    latestMigration: (row!.latest_migration as string | null) ?? null,
  };
}

/** 스냅숏과 다른 항목 — 이름: [스냅숏, 지금] */
export function snapshotDiff(expected: DataSnapshot, actual: DataSnapshot): Record<string, [unknown, unknown]> {
  const diff: Record<string, [unknown, unknown]> = {};
  for (const key of Object.keys(expected) as (keyof DataSnapshot)[]) {
    if (expected[key] !== actual[key]) diff[key] = [expected[key], actual[key]];
  }
  return diff;
}
