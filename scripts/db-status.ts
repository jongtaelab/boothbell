/**
 * DB 상태 점검 — 읽기 전용. `npm run db:status`
 *
 * 배포 전 게이트(10-operations.md §4.4)에서 "대상 DB 가 저장소와 같은가" 를 **바꾸지 않고** 본다.
 *   · 아직 반영 안 된 SQL · 반영 뒤 내용이 바뀐 SQL (적용 이력 checksum)
 *   · 정책 수 · 정책 없는 테이블 · RLS 꺼짐 · FORCE 누락 · 앱 역할 BYPASSRLS/superuser
 * 문제가 하나라도 있으면 종료 코드 1. db:setup 과 달리 아무것도 적용하지 않는다 (READ ONLY 트랜잭션).
 * 소유자 연결(DIRECT_URL)이 필요하다 — pg_roles · schema_migration 을 읽는다.
 */
import { existsSync } from "node:fs";
import postgres from "postgres";
import { migrationReport, securityProblems, securityReport } from "./lib/db-checks";
import { describeDbTarget } from "./lib/target";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const url = process.env.DIRECT_URL;
  if (!url) throw new Error("DIRECT_URL 필요");
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const { migrations, security } = await sql.begin("READ ONLY", async (tx) => ({
      migrations: await migrationReport(tx as unknown as postgres.Sql),
      security: await securityReport(tx as unknown as postgres.Sql),
    }));
    const problems = [
      ...(migrations.journal ? [] : ["적용 이력 테이블(schema_migration)이 없다 — npm run db:setup (기존 DB 는 --baseline)"]),
      ...(migrations.pending.length ? [`반영 안 된 SQL: ${migrations.pending.join(", ")}`] : []),
      ...(migrations.changed.length ? [`반영 뒤 내용이 바뀐 SQL: ${migrations.changed.join(", ")}`] : []),
      ...securityProblems(security),
    ];
    console.log(`대상: ${describeDbTarget(url)}`);
    console.log(`정책: ${security.policies}개 (기대 ${security.expectedPolicies}) · 앱 역할 BYPASSRLS: ${security.appRole.bypassRls ?? "역할 없음"}`);
    if (problems.length === 0) {
      console.log("저장소와 일치 · 격리 설정 이상 없음");
    } else {
      for (const p of problems) console.log(`❌ ${p}`);
      process.exitCode = 1;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch(() => {
  console.error("DB 상태 점검 실패. DIRECT_URL·네트워크를 확인하세요.");
  process.exitCode = 1;
});
