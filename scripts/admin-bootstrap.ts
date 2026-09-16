/**
 * 초기 관리자 등록. 마이그레이션 뒤에 사람이 직접 한 번만 실행한다. 앱은 절대 부르지 않는다.
 *
 * 2026-09-16 (D-091): 인증 앱 비밀키(ADMIN_TOTP_SECRET)를 더 받지 않는다.
 * 두 번째 단계는 등록한 이메일로 가는 6자리 코드다 — 등록 시점에 따로 준비할 것이 없다.
 * 옛 변수를 그대로 둔 채 실행하면 **조용히 무시하지 않고 멈춘다** (지금도 인증 앱을 쓰는 줄 알까 봐).
 */
import { existsSync, openSync, closeSync, writeFileSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { hashAdminSecret, newRecoveryCodes, normalizeRecovery } from "../lib/admin/token";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const output = process.argv[2];
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const passwordHash = process.env.ADMIN_PASSWORD_HASH;
  const url = process.env.DIRECT_URL;
  if (process.env.ADMIN_TOTP_SECRET) throw new Error("ADMIN_TOTP_SECRET 는 더 쓰지 않습니다 (이메일 코드로 전환). 환경변수에서 지우고 다시 실행하세요");
  if (!output || !email || !passwordHash || !url) throw new Error("설정 누락");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error("설정 형식 오류");
  if (!/^scrypt\$(?:1[4-9]|20)\$(?:[1-9]|1[0-6])\$[1-4]\$[A-Za-z0-9_-]{22,}\$[A-Za-z0-9_-]{43}$/.test(passwordHash)) throw new Error("비밀번호 해시 형식 오류");
  const codes = newRecoveryCodes();
  const hashes = codes.map(code => hashAdminSecret(normalizeRecovery(code), "recovery"));
  // Reserve a private file before touching the DB; never overwrite another file.
  const path = resolve(output);
  const file = openSync(path, "wx", 0o600);
  closeSync(file);
  const sql = postgres(url, { max: 1, prepare: false });
  let committed = false;
  try {
    await sql.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended('admin-bootstrap',0))`;
      const existing = await tx`SELECT id FROM super_admin LIMIT 1`;
      if (existing.length) throw new Error("관리자가 이미 등록되어 있습니다");
      const id = randomUUID();
      await tx`INSERT INTO super_admin (id,email,password_hash) VALUES (${id},${email},${passwordHash})`;
      for (const hash of hashes) await tx`INSERT INTO admin_recovery_code (admin_id,code_hash) VALUES (${id},${hash})`;
      await tx`INSERT INTO audit_log (actor_type,action,target_type,target_id,reason) VALUES ('system','admin.bootstrapped','superadmin',${id},'명시적 초기 관리자 등록')`;
      writeFileSync(path, `부스벨 관리자 복구 코드 — 각 코드 1회 사용\n${codes.join("\n")}\n`, { mode: 0o600 });
    });
    committed = true;
    console.log("초기 관리자 등록 완료. 지정한 비공개 파일의 복구 코드를 안전하게 보관하세요.");
  } finally {
    if (!committed) unlinkSync(path);
    await sql.end();
  }
}

main().catch(() => {
  // Database diagnostics can include credentials or query values: do not print them.
  console.error("초기 관리자 등록 실패. 환경변수·마이그레이션·기존 관리자 여부·출력 파일 경로를 확인하세요. 기존 관리자는 덮어쓰지 않습니다.");
  process.exitCode = 1;
});
