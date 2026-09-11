/**
 * 비밀번호 해시 — node:crypto scrypt.
 *
 * 왜 scrypt 인가 (argon2 · bcrypt 가 아니라)
 *  - 내장이라 의존성 0. 네이티브 바인딩이 없어 「로컬은 되는데 배포만 죽는」 일이 없다
 *  - OWASP 가 argon2id 다음으로 허용한다 (N=2^17, r=8, p=1)
 *  → docs/04-tenancy-security.md §8.2 · in-progress/2026-09-10_인증_세션_기반/02 §5
 *
 * 저장 형식 : scrypt$<logN>$<r>$<p>$<salt>$<hash>   (salt·hash 는 base64url)
 *   파라미터를 문자열에 같이 넣는다. 나중에 값을 바꿔도 옛 해시가 그대로 검증되고,
 *   needsRehash() 가 true 면 다음 로그인 때 새 값으로 다시 저장하면 된다 (무중단 교체).
 *
 * ★ 동기 함수(scryptSync)를 쓰지 않는다. 128MiB · 수백 ms 가 걸려서
 *   그동안 서버가 다른 요청을 전혀 못 받는다.
 * ★ maxmem 을 반드시 준다. Node 기본값(32MiB)으로는 N=2^17 이 에러로 끝난다.
 * ★ 이 함수를 트랜잭션 안에서 부르지 않는다. 계산하는 동안 DB 커넥션을 쥐게 된다.
 */
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const LOG_N = 17;
const R = 8;
const P = 1;
const KEY_LEN = 32;
const SALT_LEN = 16;
/** 128 · N · r = 128MiB 가 필요하다. 여유를 둔다. */
const MAX_MEM = 256 * 1024 * 1024;

/**
 * 계정이 없을 때 검증을 돌릴 가짜 해시.
 * 계정이 없다고 바로 실패하면 응답이 수백 ms 빨라져서 **가입 여부가 샌다.**
 */
const DUMMY_HASH =
  `scrypt$${LOG_N}$${R}$${P}$${Buffer.alloc(SALT_LEN, 7).toString("base64url")}$${Buffer.alloc(KEY_LEN).toString("base64url")}`;

/**
 * 같은 글자가 기기마다 다른 바이트로 들어오는 것을 막는다.
 * 한글은 조합형(NFD)·완성형(NFC)으로 올 수 있어서 정규화하지 않으면
 * 폰에서 만든 비밀번호가 노트북에서 틀렸다고 나올 수 있다.
 */
const normalize = (password: string) => password.normalize("NFKC");

function derive(password: string, salt: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(normalize(password), salt, KEY_LEN, { N: 2 ** logN, r, p, maxmem: MAX_MEM }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LEN);
  const key = await derive(password, salt, LOG_N, R, P);
  return `scrypt$${LOG_N}$${R}$${P}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

type Parsed = { logN: number; r: number; p: number; salt: Buffer; hash: Buffer };

function parse(stored: string): Parsed | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [, n, r, p, salt, hash] = parts;
  const logN = Number(n), rr = Number(r), pp = Number(p);
  // 저장값이 망가졌을 때 엄청난 연산을 시작하지 않도록 범위를 묶는다
  if (![logN, rr, pp].every(Number.isInteger)) return null;
  if (logN < 14 || logN > 20 || rr < 1 || rr > 16 || pp < 1 || pp > 4) return null;
  const s = Buffer.from(salt ?? "", "base64url");
  const h = Buffer.from(hash ?? "", "base64url");
  if (s.length < 16 || h.length !== KEY_LEN) return null;
  return { logN, r: rr, p: pp, salt: s, hash: h };
}

/** 맞으면 true. 형식이 깨졌거나 모르는 알고리즘이면 false (예외를 던지지 않는다). */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed) return false;
  const key = await derive(password, parsed.salt, parsed.logN, parsed.r, parsed.p);
  return timingSafeEqual(key, parsed.hash);
}

/** 계정이 없을 때 부른다. 항상 false 이고, 걸리는 시간은 진짜 검증과 같다. */
export async function verifyDummy(password: string): Promise<false> {
  await verifyPassword(password, DUMMY_HASH);
  return false;
}

/** 저장된 해시가 지금 파라미터보다 약하면 true — 로그인 성공 시 다시 저장한다. */
export function needsRehash(stored: string): boolean {
  const parsed = parse(stored);
  return !parsed || parsed.logN !== LOG_N || parsed.r !== R || parsed.p !== P;
}
