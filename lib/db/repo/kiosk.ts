import { and, asc, count, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { kiosk } from "../schema";
import type { Tx } from "../tx";
import { ConflictError } from "../context";

export async function getForUpdate(tx: Tx, id: string) {
  const [row] = await tx.select({ id: kiosk.id, mode: kiosk.mode }).from(kiosk)
    .where(and(eq(kiosk.id, id), isNull(kiosk.revokedAt))).for("update").limit(1);
  if (!row) throw new ConflictError("기기를 찾을 수 없습니다.");
  return row;
}

export async function listForAdmin(tx: Tx) {
  return tx.select({
    id: kiosk.id,
    name: kiosk.name,
    mode: kiosk.mode,
    pairingCode: kiosk.pairingCode,
    pairingExpires: kiosk.pairingExpires,
    pairedAt: kiosk.pairedAt,
    lastSeen: kiosk.lastSeen,
    createdAt: kiosk.createdAt,
  }).from(kiosk).where(isNull(kiosk.revokedAt)).orderBy(asc(kiosk.createdAt));
}

/** 발급·연결·용도 변경의 한도 판정을 한 부스씩 직렬화한다. */
export async function lockDeviceSlots(tx: Tx) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:pair:' || current_setting('app.booth_id', true), 0))`);
}

export async function countPaired(tx: Tx, mode: "order" | "display", excludeId?: string) {
  const [row] = await tx.select({ n: count() }).from(kiosk).where(and(
    eq(kiosk.mode, mode),
    isNotNull(kiosk.pairedAt),
    isNull(kiosk.revokedAt),
    excludeId ? ne(kiosk.id, excludeId) : undefined,
  ));
  return Number(row?.n ?? 0);
}

export async function createPairing(tx: Tx, values: {
  name: string;
  mode: "order" | "display";
  code: string;
  expiresAt: Date;
}) {
  // 한 부스에서 유효한 연결 코드는 하나만 둔다. 동시 발급도 직렬화한다.
  await lockDeviceSlots(tx);
  const replaced = await tx.update(kiosk).set({
    revokedAt: sql`now()`, pairingCode: null, pairingExpires: null,
  }).where(and(isNull(kiosk.revokedAt), isNull(kiosk.pairedAt), isNull(kiosk.tokenHash))).returning({ id: kiosk.id });
  const [row] = await tx.insert(kiosk).values({
    boothId: sql`current_setting('app.booth_id', true)::uuid`,
    name: values.name,
    mode: values.mode,
    pairingCode: values.code,
    pairingExpires: values.expiresAt,
  }).returning({ id: kiosk.id });
  return row ? { ...row, replacedIds: replaced.map((item) => item.id) } : null;
}

export async function updateMode(tx: Tx, id: string, mode: "order" | "display") {
  const [row] = await tx.update(kiosk).set({ mode })
    .where(and(eq(kiosk.id, id), isNull(kiosk.revokedAt)))
    .returning({ id: kiosk.id });
  return row ?? null;
}

export async function revoke(tx: Tx, id: string) {
  const [row] = await tx.update(kiosk).set({
    revokedAt: new Date(),
    tokenHash: null,
    pairingCode: null,
    pairingExpires: null,
  }).where(and(eq(kiosk.id, id), isNull(kiosk.revokedAt))).returning({ id: kiosk.id });
  return row ?? null;
}
