/**
 * 관리자 비밀번호 재설정 — 소유자가 서버에서 직접 실행한다. `npm run admin:reset-password`
 *
 * ★ 왜 화면이 아니라 CLI 인가 (2026-09-16 · 결정 E3)
 *   두 번째 단계를 이메일 코드로 바꾸면서, 비밀번호까지 메일로 되찾게 하면
 *   **메일 계정 하나가 곧 관리자 전체**가 된다. 그래서 되찾는 길은 앱에 두지 않았다.
 *   이메일이 털려도 비밀번호를 모르면 로그인할 수 없다 — 그것이 이 파일이 존재하는 이유다.
 *
 * ★ 비밀번호는 인자로 받지 않는다. 셸 기록(.zsh_history)과 프로세스 목록에 남는다.
 *   화면에 보이지 않게 두 번 입력받아 대조한다.
 *
 * 하는 일: 비밀번호 해시 교체 · password_changed_at 갱신 · **관리자 세션 전부 폐기** ·
 *          대기 중인 이메일 코드 전부 폐기 · 감사 기록 1건. 복구 코드는 건드리지 않는다.
 * 소유자 연결(DIRECT_URL)이 필요하다 — super_admin 은 앱 역할에 0행으로 보인다(RLS).
 */
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import postgres from "postgres";
import { hashPassword } from "../lib/auth/password";
import { describeDbTarget } from "./lib/target";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const MIN_LENGTH = 12;

/** 입력한 글자가 화면에 보이지 않게 받는다. */
export function askHidden(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    const output = rl as unknown as { output?: { write(chunk: string): void } };
    const write = output.output?.write.bind(output.output);
    let shown = true;
    (rl as unknown as { _writeToOutput(text: string): void })._writeToOutput = (text: string) => {
      if (!write) return;
      if (shown) { write(text); shown = false; return; }
      write(text.includes("\n") ? "\n" : "");
    };
    rl.question(question, (answer) => { rl.close(); resolve(answer); });
  });
}

export function checkPassword(first: string, second: string): string | null {
  if (first.length < MIN_LENGTH) return `비밀번호는 ${MIN_LENGTH}자 이상이어야 합니다.`;
  if (first.length > 128) return "비밀번호는 128자 이하여야 합니다.";
  if (first !== second) return "두 번 입력한 비밀번호가 다릅니다.";
  return null;
}

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const url = process.env.DIRECT_URL;
  if (!email || !url) throw new Error("ADMIN_EMAIL 과 DIRECT_URL 이 필요합니다");
  console.log(`대상 DB: ${describeDbTarget(url)}`);
  console.log("이 관리자의 비밀번호를 바꾸고 **모든 관리자 세션을 폐기**합니다. 복구 코드는 그대로 둡니다.\n");

  const first = await askHidden("새 비밀번호: ");
  const second = await askHidden("새 비밀번호 확인: ");
  const problem = checkPassword(first, second);
  if (problem) throw new Error(problem);
  const hash = await hashPassword(first);

  const sql = postgres(url, { max: 1, prepare: false });
  try {
    const changed = await sql.begin(async (tx) => {
      const [admin] = await tx`SELECT id FROM super_admin WHERE email=${email} FOR UPDATE`;
      if (!admin) throw new Error("그 이메일의 관리자가 없습니다");
      await tx`UPDATE super_admin SET password_hash=${hash}, password_changed_at=now() WHERE id=${admin.id}`;
      await tx`UPDATE admin_session SET revoked_at=now() WHERE admin_id=${admin.id} AND revoked_at IS NULL`;
      await tx`UPDATE admin_email_challenge SET revoked_at=now() WHERE admin_id=${admin.id} AND used_at IS NULL AND revoked_at IS NULL`;
      await tx`INSERT INTO audit_log (actor_type,action,target_type,target_id,reason)
               VALUES ('system','admin.password_reset','superadmin',${admin.id},'소유자 CLI 재설정')`;
      return true;
    });
    if (changed) console.log("\n완료. 새 비밀번호로 로그인한 뒤, 이메일 코드가 오는지 바로 확인하세요.");
  } finally {
    await sql.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    // 접속 문자열·쿼리 값이 섞일 수 있어 원문은 찍지 않는다.
    console.error(`관리자 비밀번호 재설정 실패: ${error instanceof Error ? error.message : "알 수 없는 오류"}`);
    process.exitCode = 1;
  });
}
