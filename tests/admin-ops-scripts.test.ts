/**
 * 관리자 운영 스크립트 — 초기 등록(admin:bootstrap)과 상태 점검(admin:status)을 실제로 실행한다.
 *
 * ★ 공유 테스트 DB 가 아니라 **이 테스트가 만든 빈 DB** 에서 돈다.
 *   bootstrap 은 "관리자가 한 명이라도 있으면 거부" 하므로, 다른 테스트 파일이 동시에 관리자 행을 넣으면
 *   결과가 흔들린다. CREATE DATABASE 가 필요해 일회용 DB(TEST_ALLOW_DDL=true)에서만 실행한다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_운영_검증_관리자_보존_복구!/05_수용_시나리오.md ADM-01 · ADM-02
 */
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allowDdl, hasOwnerDatabase, loadEnvLocal } from "./helpers/env";
import { describeDbTarget, statusWarnings } from "../scripts/admin-status";

loadEnvLocal();

describe("관리자 상태 점검 — 순수 함수", () => {
  it("대상 주소에서 비밀번호를 빼고 보여 준다", () => {
    expect(describeDbTarget("postgresql://postgres:secret@localhost:5432/postgres")).toBe("localhost:5432/postgres");
    expect(describeDbTarget("postgresql://postgres:secret@db.abcdefghijklmnopqrst.supabase.co:5432/postgres")).toBe("Supabase abcdefghijklmnopqrst");
    expect(describeDbTarget("postgresql://postgres.abcdefghijklmnopqrst:secret@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres")).toBe("Supabase abcdefghijklmnopqrst (풀러)");
    expect(describeDbTarget("not a url")).not.toContain("not a url");
  });

  it("미등록·비활성·복수 관리자·복구 코드 부족을 경고한다", () => {
    expect(statusWarnings({ admins: 0, activeAdmins: 0, unusedRecoveryCodes: 0, liveSessions: 0 })[0]).toContain("등록되지 않았습니다");
    expect(statusWarnings({ admins: 1, activeAdmins: 0, unusedRecoveryCodes: 10, liveSessions: 0 })[0]).toContain("활성 관리자가 없습니다");
    expect(statusWarnings({ admins: 2, activeAdmins: 2, unusedRecoveryCodes: 10, liveSessions: 0 }).join()).toContain("2명 이상");
    expect(statusWarnings({ admins: 1, activeAdmins: 1, unusedRecoveryCodes: 4, liveSessions: 1 }).join()).toContain("4개");
    expect(statusWarnings({ admins: 1, activeAdmins: 1, unusedRecoveryCodes: 5, liveSessions: 1 })).toEqual([]);
  });
});

describe.skipIf(!hasOwnerDatabase() || !allowDdl())("관리자 운영 스크립트 — 빈 DB 에서 실제 실행", { timeout: 120_000 }, () => {
  const dbName = `bb_admin_ops_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const email = `ops-${randomUUID().slice(0, 8)}@example.invalid`;
  // 2026-09-16 (D-091): 등록에 인증 앱 비밀키를 더 받지 않는다. 옛 변수를 주면 멈춰야 한다.
  const retiredTotp = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  let admin: import("postgres").Sql;
  let target: import("postgres").Sql;
  let targetUrl: string;
  let workDir: string;
  let passwordHash: string;

  function run(script: string, extra: Record<string, string>, args: string[] = []) {
    const env: NodeJS.ProcessEnv = {
      NODE_ENV: "test",
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      DIRECT_URL: targetUrl,
      DATABASE_URL: targetUrl,
      ENCRYPTION_KEY: process.env.ENCRYPTION_KEY ?? "",
      ADMIN_SESSION_SECRET: process.env.ADMIN_SESSION_SECRET ?? "isolated-admin-ops-test-key-000000000",
      ...extra,
    };
    // .env.local 이 있어도 이미 넣은 값은 덮어쓰지 않는다 (process.loadEnvFile 규칙)
    const out = spawnSync(join(process.cwd(), "node_modules/.bin/tsx"), [script, ...args], { env, encoding: "utf8" });
    return { code: out.status, stdout: out.stdout, stderr: out.stderr };
  }

  const bootstrapEnv = () => ({ ADMIN_EMAIL: email, ADMIN_PASSWORD_HASH: passwordHash });
  const counts = async () => {
    const [row] = await target<{ admins: number; codes: number; audits: number }[]>`
      SELECT (SELECT count(*) FROM super_admin)::int AS admins,
             (SELECT count(*) FROM admin_recovery_code)::int AS codes,
             (SELECT count(*) FROM audit_log WHERE action = 'admin.bootstrapped')::int AS audits`;
    return row!;
  };

  beforeAll(async () => {
    const postgres = (await import("postgres")).default;
    admin = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE DATABASE ${dbName}`);
    const url = new URL(process.env.DIRECT_URL!);
    url.pathname = `/${dbName}`;
    targetUrl = url.toString();
    const setup = run("scripts/db-setup.ts", { APP_DB_PASSWORD: "admin-ops-test-app-password-000" });
    expect(setup.code, setup.stderr).toBe(0);
    target = postgres(targetUrl, { max: 1, prepare: false, onnotice: () => {} });
    const { hashPassword } = await import("@/lib/auth/password");
    passwordHash = await hashPassword("admin-ops-test-password-1");
    workDir = mkdtempSync(join(tmpdir(), "bb-admin-ops-"));
  });

  afterAll(async () => {
    await target?.end({ timeout: 5 });
    if (admin) {
      await admin.unsafe(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
      await admin.end({ timeout: 5 });
    }
    if (workDir) rmSync(workDir, { recursive: true, force: true });
  });

  it("등록 전 상태 점검은 관리자 0명과 등록 안내만 보여 준다 (읽기 전용)", async () => {
    const status = run("scripts/admin-status.ts", {});
    expect(status.code, status.stderr).toBe(0);
    expect(status.stdout).toContain("관리자: 0명");
    expect(status.stdout).toContain("등록되지 않았습니다");
    expect(status.stdout).not.toContain("admin-ops-test-app-password");
    expect(await counts()).toEqual({ admins: 0, codes: 0, audits: 0 });
  });

  it("설정 형식이 틀리면 파일도 DB 도 만들지 않는다", async () => {
    const path = join(workDir, "bad-config.txt");
    const result = run("scripts/admin-bootstrap.ts", { ...bootstrapEnv(), ADMIN_EMAIL: "이메일아님" }, [path]);
    expect(result.code).toBe(1);
    expect(existsSync(path)).toBe(false);
    expect(await counts()).toEqual({ admins: 0, codes: 0, audits: 0 });
  });

  it("출력 파일이 이미 있으면 덮어쓰지 않고 DB 도 바꾸지 않는다", async () => {
    const path = join(workDir, "taken.txt");
    writeFileSync(path, "다른 파일");
    const result = run("scripts/admin-bootstrap.ts", bootstrapEnv(), [path]);
    expect(result.code).toBe(1);
    expect(readFileSync(path, "utf8")).toBe("다른 파일");
    expect(await counts()).toEqual({ admins: 0, codes: 0, audits: 0 });
  });

  it("옛 ADMIN_TOTP_SECRET 을 주면 조용히 무시하지 않고 멈춘다", async () => {
    const path = join(workDir, "retired.txt");
    const result = run("scripts/admin-bootstrap.ts", { ...bootstrapEnv(), ADMIN_TOTP_SECRET: retiredTotp }, [path]);
    expect(result.code).toBe(1);
    expect(existsSync(path)).toBe(false);
    expect(await counts()).toEqual({ admins: 0, codes: 0, audits: 0 });
  });

  it("ADM-01 최초 등록: 관리자 1명 · 복구 코드 10개 · 파일 0600 · 감사 1건 · 화면에 비밀 없음", async () => {
    const path = join(workDir, "codes.txt");
    const result = run("scripts/admin-bootstrap.ts", bootstrapEnv(), [path]);
    expect(result.code, result.stderr).toBe(0);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    const codes = readFileSync(path, "utf8").trim().split("\n").slice(1);
    expect(codes).toHaveLength(10);
    for (const code of codes) expect(code).toMatch(/^[A-F0-9]{4}(-[A-F0-9]{4}){4}$/);
    expect(await counts()).toEqual({ admins: 1, codes: 10, audits: 1 });
    const printed = result.stdout + result.stderr;
    for (const code of codes) expect(printed).not.toContain(code);
    expect(printed).not.toContain(email);
    // DB 에는 복구 코드 원문이 없고, 인증 앱 비밀키 자리는 비어 있다
    const dump = JSON.stringify(await target`SELECT * FROM super_admin`) + JSON.stringify(await target`SELECT * FROM admin_recovery_code`);
    for (const code of codes) expect(dump).not.toContain(code);
    const [row] = await target`SELECT totp_secret_enc FROM super_admin`;
    expect(row!.totp_secret_enc).toBeNull();
  });


  it("ADM-02 두 번째 등록은 거부되고 DB·새 출력 파일이 남지 않는다", async () => {
    const path = join(workDir, "second.txt");
    const result = run("scripts/admin-bootstrap.ts", { ...bootstrapEnv(), ADMIN_EMAIL: `other-${email}` }, [path]);
    expect(result.code).toBe(1);
    expect(existsSync(path)).toBe(false);
    expect(await counts()).toEqual({ admins: 1, codes: 10, audits: 1 });
  });

  it("등록 후 상태 점검은 수만 보여 주고 이메일을 출력하지 않는다", async () => {
    const status = run("scripts/admin-status.ts", {});
    expect(status.code, status.stderr).toBe(0);
    expect(status.stdout).toContain("관리자: 1명 (활성 1 · 비활성 0)");
    expect(status.stdout).toContain("미사용 복구 코드: 10개");
    expect(status.stdout).toContain("살아 있는 관리자 세션: 0개");
    expect(status.stdout).toContain("이상 없음");
    expect(status.stdout).not.toContain(email);
    // 비활성화하면 경고한다 — 탈취 대응 런북(§10.4)의 첫 조치가 비활성화다
    await target`UPDATE super_admin SET disabled_at = now()`;
    const disabled = run("scripts/admin-status.ts", {});
    expect(disabled.stdout).toContain("활성 관리자가 없습니다");
    expect(disabled.stdout).toContain("미사용 복구 코드: 0개");
  });
});
