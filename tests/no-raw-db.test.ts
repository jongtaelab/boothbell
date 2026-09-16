/**
 * ★ 병합 차단 테스트.
 *
 * 부스 데이터에 닿는 코드가 withBooth() 밖에서 db 를 직접 쓰면 격리가 깨진다.
 * RLS 컨텍스트가 없는 커넥션에서는 정책이 booth_id 를 비교할 값을 못 찾아
 * "조용히" 잘못된 결과를 낼 수 있다. 그래서 소스에서 직접 막는다.
 *
 * → docs/04-tenancy-security.md §3.2 · lib/db/tx.ts
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SCAN = ["app", "lib", "components", "proxy.ts"];
/** db 를 직접 만져도 되는 곳 — 여기 외에는 허용하지 않는다 */
const ALLOW = new Set([
  "lib/db/client.ts",
  "lib/db/tx.ts",
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

const files = SCAN.flatMap((d) => {
  const p = join(ROOT, d);
  try { return statSync(p).isDirectory() ? walk(p) : [p]; } catch { return []; }
});

describe("부스 격리 — 소스 규칙", () => {
  it("withBooth() 밖에서 db 를 직접 쓰지 않는다", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(ROOT, file);
      if (ALLOW.has(rel)) continue;
      const src = readFileSync(file, "utf8");
      // `db.` 로 시작하는 직접 접근 (주석 제외)
      const hit = src.split("\n").some((line, i) => {
        const l = line.trim();
        if (l.startsWith("//") || l.startsWith("*") || l.startsWith("/*")) return false;
        // `db.select(...)` 와 `getDb().select(...)` 를 모두 잡는다.
        // 2026.09.09 커넥션을 지연 생성으로 바꾸면서 호출 형태가 하나 늘었다.
        return /(\bdb|getDb\(\))\s*\.\s*(select|insert|update|delete|execute|transaction)\b/.test(l);
      });
      if (hit) offenders.push(rel);
    }
    expect(offenders, `withBooth() 를 거치지 않고 db 를 직접 씁니다:\n  ${offenders.join("\n  ")}`).toEqual([]);
  });

  it("저장소 함수는 booth_id 를 인자로 받지 않는다", () => {
    // 컨텍스트가 이미 부스를 정한다. 인자로 받으면 남의 부스 id 를 넘길 수 있다.
    const repoDir = join(ROOT, "lib/db/repo");
    const offenders: string[] = [];
    for (const file of walk(repoDir)) {
      const src = readFileSync(file, "utf8");
      // 예외 — INSERT 에 booth_id 컬럼이 필요한 곳
      //   createOrder : 키오스크 주문 생성
      //   결제 4종 (0016) : 웹훅에는 부스 문맥이 없다. booth_id 는 사람이 넘기는 값이 아니라
      //     **잠근 billing_checkout 행에서 읽은 값**이며, 호출 경로는 lib/billing/system.ts 하나뿐이다
      const EXCEPT = "createOrder|recordTransaction|activateSubscription|cancelSubscription|queueEmail";
      if (new RegExp(`export async function (?!(?:${EXCEPT})\\b)\\w+\\([^)]*\\bboothId\\s*:`, "s").test(src)) {
        offenders.push(relative(ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  /** 주석을 뺀 코드 줄 */
  const codeLines = (src: string) =>
    src.split("\n").filter((line) => {
      const l = line.trim();
      return !(l.startsWith("//") || l.startsWith("*") || l.startsWith("/*"));
    });

  it("withSystem 은 허용된 곳에서만 쓴다 — 격리 예외가 번지지 않게", () => {
    // system 컨텍스트는 모든 부스를 본다. 쓰는 곳이 늘면 격리 예외가 늘어난다.
    // 인증은 lib/auth/system.ts 의 authSystem() 한 곳을 지난다. → in-progress/2026-09-10_인증_세션_기반/02 §4
    const allowed = new Set([
      "lib/db/tx.ts",                        // 정의
      "lib/auth/system.ts",                  // 인증 예외 7개의 관문
      "lib/kiosk/system.ts",                // 페어링 코드·기기 토큰으로 부스를 찾는 관문
      "lib/team/system.ts",                 // 가입 전 팀 초대 토큰 확인·수락 관문
      "lib/withdrawal/system.ts",            // 탈퇴 복구·만료 처리 전용 관문
      "lib/admin/system.ts",                 // 관리자 로그인 제한·감사 전용 관문
      "lib/notify/system.ts",                // 문자 outbox claim·완료 전용 관문
      "lib/ops/system.ts",                   // 실행 원장·경보·감시·보존 파기 전용 관문 (2026-09-15)
      "app/api/health/route.ts",             // DB 생존 확인
      "app/api/cron/purge-phones/route.ts",  // 전화번호 파기
      "app/api/cron/integrity/route.ts",     // 정합성 점검
      "lib/billing/system.ts",               // 결제 웹훅 수신·처리 전용 관문
    ]);
    const offenders = files
      .map((f) => relative(ROOT, f))
      .filter((rel) => !allowed.has(rel))
      .filter((rel) => codeLines(readFileSync(join(ROOT, rel), "utf8")).some((l) => /\bwithSystem\b/.test(l)));
    expect(offenders, `허용되지 않은 곳에서 withSystem 을 씁니다:\n  ${offenders.join("\n  ")}`).toEqual([]);
  });

  it("RLS 문맥을 account 로 바꾸는 assumeAuthenticatedAccount 는 인증 성공 경로에서만 쓴다", () => {
    // 가입·로그인(lib/auth)과 팀원 초대 수락(lib/team/service.ts)뿐이다.
    // 다른 곳에서 쓰면 system 문맥에서 임의 계정으로 행세할 수 있다.
    const allowed = (rel: string) => rel.startsWith("lib/auth/") || rel === "lib/team/service.ts";
    const offenders = files
      .map((f) => relative(ROOT, f))
      .filter((rel) => !allowed(rel))
      .filter((rel) => codeLines(readFileSync(join(ROOT, rel), "utf8")).some((l) => /\bassumeAuthenticatedAccount\b/.test(l)));
    expect(offenders, `허용되지 않은 곳에서 assumeAuthenticatedAccount 를 씁니다:\n  ${offenders.join("\n  ")}`).toEqual([]);
  });

  it("탈퇴 system 예외는 복구와 만료 처리 두 개뿐이다", () => {
    const src = readFileSync(join(ROOT, "lib/withdrawal/system.ts"), "utf8");
    const list = src.match(/WITHDRAWAL_SYSTEM_EXCEPTIONS = \[([^\]]*)\]/)?.[1] ?? "";
    expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual(["processDue", "restore"]);
  });

  it("인증의 격리 예외는 문서화된 일곱 개뿐이다", () => {
    const src = readFileSync(join(ROOT, "lib/auth/system.ts"), "utf8");
    const list = src.match(/AUTH_EXCEPTIONS = \[([^\]]*)\]/)?.[1] ?? "";
    const names = [...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort();
    // 여기를 고쳐야 한다면 먼저 02_설계.md §4 에 withBooth 로 안 되는 이유를 쓴다
    // 2026-09-16 D-092 — 가입이 코드 요청·재발송·확인으로 나뉘고 링크 인증 둘이 빠졌다 (DECISIONS.md D-092)
    expect(names).toEqual(["confirmSignUp", "logIn", "requestPasswordReset", "requestSignUpCode", "resendSignUpCode", "resetPassword", "resolveSession"]);

    // authSystem 은 lib/auth 밖에서 쓰지 않는다
    const outside = files
      .map((f) => relative(ROOT, f))
      .filter((rel) => !rel.startsWith("lib/auth/"))
      .filter((rel) => codeLines(readFileSync(join(ROOT, rel), "utf8")).some((l) => /\bauthSystem\b/.test(l)));
    expect(outside, "lib/auth 밖에서 authSystem 을 씁니다").toEqual([]);
  });

  it("기기 system 예외는 페어링과 토큰 확인 두 개뿐이다", () => {
    const src = readFileSync(join(ROOT, "lib/kiosk/system.ts"), "utf8");
    const list = src.match(/KIOSK_SYSTEM_EXCEPTIONS = \[([^\]]*)\]/)?.[1] ?? "";
    expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual(["pair", "resolve"]);
  });

  it("팀 초대 system 예외는 확인과 수락 두 개뿐이다", () => {
    const src = readFileSync(join(ROOT, "lib/team/system.ts"), "utf8");
    const list = src.match(/TEAM_SYSTEM_EXCEPTIONS = \[([^\]]*)\]/)?.[1] ?? "";
    expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual(["acceptInvite", "resolveInvite"]);
  });

  it("관리자 system 예외는 DB 인증·세션·복구·비밀번호의 일곱 개뿐이다", () => {
    const src = readFileSync(join(ROOT, "lib/admin/system.ts"), "utf8");
    const list = src.match(/ADMIN_SYSTEM_EXCEPTIONS = \[([^\]]*)\]/)?.[1] ?? "";
    // 2026-09-16 이메일 코드 전환(D-091): authenticate → startLogin(1단계) · finishLogin(2단계),
    // changePassword 는 /admin/security 비밀번호 변경. 늘리려면 04-tenancy-security §5.3 에 이유를 먼저 쓴다.
    expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual(["changePassword", "finishLogin", "loginCandidate", "logout", "resolveSession", "rotateRecovery", "startLogin"]);
  });

  it("문자 system 예외는 claim과 완료 두 개뿐이다", () => {
    const src = readFileSync(join(ROOT, "lib/notify/system.ts"), "utf8");
    const list = src.match(/NOTIFICATION_SYSTEM_EXCEPTIONS = \[([^\]]*)\]/)?.[1] ?? "";
    expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1]).sort()).toEqual(["claim", "finish"]);
  });

  it("화면·API 는 lib/auth 의 입구(index)로만 들어온다", () => {
    // 내부 파일(session·system·password…)을 직접 가져오면 DAL 을 우회할 수 있다.
    // proxy.ts 는 import 가 없어야 해서 cookie-name 만 예외다.
    const offenders = files
      .map((f) => relative(ROOT, f))
      .filter((rel) => !rel.startsWith("lib/"))
      .filter((rel) => /from\s+["']@\/lib\/auth\/(?!cookie-name["'])/.test(readFileSync(join(ROOT, rel), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("Server Action은 저장소나 부스 트랜잭션을 직접 호출하지 않는다", () => {
    // 쓰기 진입점은 domain service를 거쳐 정책·감사·트랜잭션을 한 덩어리로 적용한다.
    // 파일 이름이 actions.ts 가 아니어도 "use server" 로 시작하면 Server Action 이다 (예: app/app/operation-actions.ts)
    const actionFiles = files.filter((file) => /\/actions\.tsx?$/.test(file) || /^\s*["']use server["']/.test(readFileSync(file, "utf8")));
    const offenders = actionFiles
      .map((file) => relative(ROOT, file))
      .filter((rel) => {
        const src = readFileSync(join(ROOT, rel), "utf8");
        return /from\s+["']@\/lib\/db\/repo(?:\/|["'])/.test(src)
          || /\bwithBooth\s*\(/.test(codeLines(src).join("\n"));
      });
    expect(offenders, `Server Action이 domain 계층을 우회합니다:\n  ${offenders.join("\n  ")}`).toEqual([]);
  });

  it("비밀번호·토큰을 로그에 남기지 않는다", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (/console\.(log|error|warn|info)\([^)]*\b(password|passwordHash|token|tokenHash|비밀번호)\b/i.test(src)) {
        offenders.push(relative(ROOT, file));
      }
    }
    expect(offenders, "비밀번호나 토큰이 로그에 남습니다").toEqual([]);
  });

  it("전화번호를 로그에 남기지 않는다", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      if (/console\.(log|error|warn)\([^)]*\b(phone|phoneEnc|전화번호)\b/i.test(src)) {
        offenders.push(relative(ROOT, file));
      }
    }
    expect(offenders, "전화번호가 로그에 남습니다").toEqual([]);
  });
});
