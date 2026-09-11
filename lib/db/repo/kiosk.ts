import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { kiosk } from "../schema";
import type { Tx } from "../tx";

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

export async function createPairing(tx: Tx, values: {
  name: string;
  mode: "order" | "display";
  code: string;
  expiresAt: Date;
}) {
  const [row] = await tx.insert(kiosk).values({
    boothId: sql`current_setting('app.booth_id', true)::uuid`,
    name: values.name,
    mode: values.mode,
    pairingCode: values.code,
    pairingExpires: values.expiresAt,
  }).returning({ id: kiosk.id });
  return row ?? null;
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
