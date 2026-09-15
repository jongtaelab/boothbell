/**
 * 백업·복구 준비 도구 — `npm run backup:tools -- <명령>` (10-operations.md §3.6)
 *
 *   snapshot <out.json>        백업 직전 건수·합계 스냅숏 (읽기 전용, 숫자만)
 *   ledger <out.json>          삭제 원장 — 완료된 탈퇴와 파기한 부스의 UUID·시각만 (읽기 전용)
 *   manifest <dump>            덤프 파일의 SHA-256 · 크기 · 대상 · 스키마 번호를 <dump>.manifest.json 에
 *   verify <dump>              manifest 와 다시 계산한 SHA-256 이 같은지 — 다르면 종료 코드 1 (복원 시작 전)
 *
 * ★ 출력 파일은 권한 0600 · 이미 있으면 덮어쓰지 않는다.
 * ★ 삭제 원장은 DB 백업과 **다른 곳**에 둔다. 같은 곳에 두면 백업을 잃을 때 원장도 같이 잃는다 (11-legal-privacy §4.4).
 * ★ 이메일·전화번호·계좌는 어떤 출력에도 들어가지 않는다.
 */
import { createHash } from "node:crypto";
import { closeSync, createReadStream, existsSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { dataSnapshot } from "./lib/db-checks";
import { describeDbTarget } from "./lib/target";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export type DeletionLedger = {
  exportedAt: string;
  withdrawals: { id: string; scope: "account" | "booth"; accountId: string; boothId: string; completedAt: string }[];
  purgedBooths: { boothId: string; purgedAt: string }[];
};

export type BackupManifest = { file: string; bytes: number; sha256: string; createdAt: string; target: string | null; latestMigration: string | null };

/** 이미 있는 파일은 덮어쓰지 않고 0600 으로 만든다 */
function writePrivate(path: string, content: string) {
  const fd = openSync(resolve(path), "wx", 0o600);
  try {
    writeFileSync(fd, content);
  } finally {
    closeSync(fd);
  }
}

export function sha256File(path: string): Promise<string> {
  return new Promise((ok, fail) => {
    const hash = createHash("sha256");
    createReadStream(path).on("data", (chunk) => hash.update(chunk)).on("error", fail).on("end", () => ok(hash.digest("hex")));
  });
}

async function withOwner<T>(fn: (sql: postgres.Sql, url: string) => Promise<T>): Promise<T> {
  const url = process.env.DIRECT_URL;
  if (!url) throw new Error("DIRECT_URL 필요");
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return (await sql.begin("READ ONLY", (tx) => fn(tx as unknown as postgres.Sql, url))) as T;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function main() {
  const [command, path] = process.argv.slice(2);
  if (!command || !path) throw new Error("사용법: snapshot|ledger|manifest|verify <파일>");

  if (command === "snapshot") {
    const snap = await withOwner(async (sql, url) => ({ takenAt: new Date().toISOString(), target: describeDbTarget(url), ...(await dataSnapshot(sql)) }));
    writePrivate(path, JSON.stringify(snap, null, 2));
    console.log(`스냅숏 저장: 부스 ${snap.booths} · 주문 ${snap.orders} · 완료 매출 ${snap.completedRevenue} · 스키마 ${snap.latestMigration}`);
    return;
  }

  if (command === "ledger") {
    const ledger = await withOwner(async (sql): Promise<DeletionLedger> => {
      const withdrawals = await sql<{ id: string; scope: "account" | "booth"; account_id: string; booth_id: string; completed_at: Date }[]>`
        SELECT id, scope, account_id, booth_id, completed_at FROM withdrawal_request WHERE status = 'completed' ORDER BY completed_at`;
      const purged = await sql<{ booth_id: string; purged_at: Date }[]>`
        SELECT booth_id, purged_at FROM booth_retention WHERE status = 'purged' ORDER BY purged_at`;
      return {
        exportedAt: new Date().toISOString(),
        withdrawals: withdrawals.map((w) => ({ id: w.id, scope: w.scope, accountId: w.account_id, boothId: w.booth_id, completedAt: new Date(w.completed_at).toISOString() })),
        purgedBooths: purged.map((p) => ({ boothId: p.booth_id, purgedAt: new Date(p.purged_at).toISOString() })),
      };
    });
    writePrivate(path, JSON.stringify(ledger, null, 2));
    console.log(`삭제 원장 저장: 탈퇴 ${ledger.withdrawals.length} · 파기한 부스 ${ledger.purgedBooths.length}`);
    return;
  }

  if (command === "manifest") {
    const url = process.env.DIRECT_URL;
    let latest: string | null = null;
    if (url) latest = await withOwner(async (sql) => (await sql<{ m: string | null }[]>`SELECT max(name) AS m FROM schema_migration WHERE name ~ '^[0-9]{4}_'`)[0]?.m ?? null);
    const manifest: BackupManifest = {
      file: resolve(path).split("/").pop()!,
      bytes: statSync(path).size,
      sha256: await sha256File(path),
      createdAt: new Date().toISOString(),
      target: url ? describeDbTarget(url) : null,
      latestMigration: latest,
    };
    writePrivate(`${path}.manifest.json`, JSON.stringify(manifest, null, 2));
    console.log(`manifest 저장: ${manifest.file} · ${manifest.bytes} bytes · sha256 ${manifest.sha256.slice(0, 12)}…`);
    return;
  }

  if (command === "verify") {
    const manifest = JSON.parse(readFileSync(`${path}.manifest.json`, "utf8")) as BackupManifest;
    const actual = await sha256File(path);
    const size = statSync(path).size;
    if (actual !== manifest.sha256 || size !== manifest.bytes) {
      console.error("❌ 덤프가 manifest 와 다릅니다 — 복원하지 않습니다 (변조·손상·다른 파일)");
      process.exitCode = 1;
      return;
    }
    console.log(`✅ 덤프 무결성 확인 · 스키마 ${manifest.latestMigration ?? "알 수 없음"} · 원본 ${manifest.target ?? "알 수 없음"}`);
    return;
  }

  throw new Error("알 수 없는 명령");
}

if (process.argv[1]?.endsWith("backup-tools.ts")) {
  main().catch((error: unknown) => {
    // 접속 문자열이 섞일 수 있어 원문을 출력하지 않는다
    const known = error instanceof Error && /^(사용법|알 수 없는 명령|DIRECT_URL 필요)/.test(error.message);
    console.error(known ? (error as Error).message : "백업 도구 실패. 경로·DIRECT_URL·파일 존재 여부(덮어쓰지 않음)를 확인하세요.");
    process.exitCode = 1;
  });
}
