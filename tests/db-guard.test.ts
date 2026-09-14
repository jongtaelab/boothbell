/** 실 DB 테스트 허용 판정. DB 없이 CI 에서 돈다. */
import { describe, expect, it } from "vitest";
import { decideTestDatabase, describeTarget } from "./helpers/db-guard";

const REF = "abcdefghijklmnopqrst";
const OTHER = "zyxwvutsrqponmlkjihg";
const pooled = (ref: string, role = "boothbell_app") => `postgresql://${role}.${ref}:pw@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres`;
const direct = (ref: string) => `postgresql://postgres:pw@db.${ref}.supabase.co:5432/postgres`;

describe("테스트 DB 대상 식별", () => {
  it("풀러 주소는 사용자 이름에서, 직접 주소는 호스트에서 프로젝트를 읽는다", () => {
    expect(describeTarget(pooled(REF))).toEqual({ kind: "supabase", ref: REF });
    expect(describeTarget(pooled(REF, "postgres"))).toEqual({ kind: "supabase", ref: REF });
    expect(describeTarget(direct(REF))).toEqual({ kind: "supabase", ref: REF });
    expect(describeTarget("postgresql://u:p@localhost:5432/boothbell")).toEqual({ kind: "local", database: "boothbell" });
    expect(describeTarget("postgresql://u:p@example.com:5432/x")).toEqual({ kind: "unknown" });
    expect(describeTarget(undefined)).toBeNull();
  });
});

describe("실 DB 테스트 허용 판정", () => {
  it("허용 목록에 있는 프로젝트만 허용한다", () => {
    expect(decideTestDatabase({ DATABASE_URL: pooled(REF), DIRECT_URL: pooled(REF, "postgres"), TEST_DB_ALLOWED_REFS: REF })).toEqual({ allowed: true });
    expect(decideTestDatabase({ DATABASE_URL: pooled(REF), TEST_DB_ALLOWED_REFS: `${OTHER}, ${REF}` })).toEqual({ allowed: true });
    expect(decideTestDatabase({ DATABASE_URL: pooled(REF) }).allowed).toBe(false);
    expect(decideTestDatabase({ DATABASE_URL: pooled(REF), TEST_DB_ALLOWED_REFS: OTHER }).allowed).toBe(false);
  });

  it("소유자 연결이 다른 프로젝트를 가리키면 거부한다", () => {
    expect(decideTestDatabase({ DATABASE_URL: pooled(REF), DIRECT_URL: direct(OTHER), TEST_DB_ALLOWED_REFS: `${REF},${OTHER}` }).allowed).toBe(false);
  });

  it("배포 환경과 주소 없음은 거부한다", () => {
    expect(decideTestDatabase({ DATABASE_URL: pooled(REF), TEST_DB_ALLOWED_REFS: REF, VERCEL_ENV: "preview" }).allowed).toBe(false);
    expect(decideTestDatabase({ DATABASE_URL: pooled(REF), TEST_DB_ALLOWED_REFS: REF, NODE_ENV: "production" }).allowed).toBe(false);
    expect(decideTestDatabase({}).allowed).toBe(false);
    expect(decideTestDatabase({ DATABASE_URL: "" }).allowed).toBe(false);
  });

  it("로컬 DB 는 명시적으로 켰을 때만, CI 자리표시는 항상 거부한다", () => {
    const local = "postgresql://u:p@127.0.0.1:5432/boothbell";
    expect(decideTestDatabase({ DATABASE_URL: local }).allowed).toBe(false);
    expect(decideTestDatabase({ DATABASE_URL: local, TEST_LOCAL_DATABASE: "true" })).toEqual({ allowed: true });
    expect(decideTestDatabase({ DATABASE_URL: "postgresql://u:p@localhost:5432/ci", TEST_LOCAL_DATABASE: "true" }).allowed).toBe(false);
    expect(decideTestDatabase({ DATABASE_URL: local, DIRECT_URL: pooled(REF), TEST_LOCAL_DATABASE: "true", TEST_DB_ALLOWED_REFS: REF }).allowed).toBe(false);
  });
});
