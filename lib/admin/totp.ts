import { createHmac, timingSafeEqual } from "node:crypto";

function decodeBase32(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = value.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (const char of clean) { const index = alphabet.indexOf(char); if (index < 0) return Buffer.alloc(0); bits += index.toString(2).padStart(5, "0"); }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function codeAt(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac("sha1", secret).update(counter).digest();
  const offset = hash[hash.length - 1]! & 0x0f;
  const number = (hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(number).padStart(6, "0");
}

export function verifyTotp(input: string, encodedSecret: string): boolean {
  if (!/^\d{6}$/.test(input)) return false;
  const secret = decodeBase32(encodedSecret); if (!secret.length) return false;
  const now = Math.floor(Date.now() / 30_000);
  return [-1, 0, 1].some((delta) => timingSafeEqual(Buffer.from(input), Buffer.from(codeAt(secret, now + delta))));
}
