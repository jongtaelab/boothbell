/**
 * 비밀번호 해시 — lib/auth/password.ts
 * 한 번 해시에 ~170ms(로컬) 걸려서 테스트 수를 필요한 만큼만 둔다.
 */
import { describe, expect, it } from "vitest";
import { hashPassword, needsRehash, verifyDummy, verifyPassword } from "@/lib/auth/password";

describe("비밀번호 해시", () => {
  it("맞는 비밀번호는 통과하고 틀린 비밀번호는 거부한다", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(await verifyPassword("correct horse battery", stored)).toBe(true);
    expect(await verifyPassword("correct horse batterY", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  it("저장 형식에 알고리즘과 파라미터가 들어 있다 — 나중에 무중단으로 바꿀 수 있게", async () => {
    const stored = await hashPassword("abcdefghij");
    expect(stored).toMatch(/^scrypt\$17\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
    expect(needsRehash(stored)).toBe(false);
    expect(needsRehash(stored.replace("scrypt$17$", "scrypt$16$"))).toBe(true);
  });

  it("같은 비밀번호도 매번 다른 해시가 된다 (salt)", async () => {
    const [a, b] = await Promise.all([hashPassword("same-password"), hashPassword("same-password")]);
    expect(a).not.toBe(b);
  });

  it("한글은 조합형(NFD)으로 들어와도 완성형(NFC)과 같은 비밀번호다", async () => {
    const nfc = "부스벨비밀번호1234".normalize("NFC");
    const nfd = nfc.normalize("NFD");
    expect(nfc).not.toBe(nfd);
    const stored = await hashPassword(nfc);
    expect(await verifyPassword(nfd, stored)).toBe(true);
  });

  it("깨진 저장값·모르는 알고리즘은 예외 없이 false", async () => {
    for (const bad of ["", "plain-text", "bcrypt$12$abc", "scrypt$17$8$1$short$short", "scrypt$99$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"]) {
      await expect(verifyPassword("anything12", bad)).resolves.toBe(false);
    }
  });

  it("계정이 없을 때 쓰는 더미 검증도 실제로 해시를 계산한다 (응답 시간으로 가입 여부가 새지 않게)", async () => {
    const t = performance.now();
    await expect(verifyDummy("anything12")).resolves.toBe(false);
    // 즉시 끝나면 계산을 건너뛴 것이다. 로컬 실측 ~170ms — 넉넉히 30ms 로 본다.
    expect(performance.now() - t).toBeGreaterThan(30);
  });
});
