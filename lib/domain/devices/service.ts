import "server-only";

import { randomInt } from "node:crypto";
import type { ClientMeta, ResolvedSession } from "@/lib/auth";
import { accountAccess, boothContext } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { ConflictError, DomainError } from "@/lib/db/context";
import { kiosk } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import type { Tx } from "@/lib/db/tx";
import { assertAuthorized } from "@/lib/policy";
import { isUniqueViolation } from "@/lib/auth/errors";
import { deviceLimitMessage, deviceLimitsFor, subscriptionContextForBooth, type DeviceMode } from "@/lib/subscription";

export class DeviceLimitError extends DomainError {
  constructor(readonly mode: DeviceMode, readonly used: number, readonly limit: number) {
    super(deviceLimitMessage(mode, limit), { code: "DEVICE_LIMIT", status: 409 });
    this.name = "DeviceLimitError";
  }
}

async function assertDeviceSlot(
  tx: Tx,
  boothId: string,
  mode: DeviceMode,
  excludeId?: string,
) {
  const context = await subscriptionContextForBooth(tx, boothId);
  const policy = deviceLimitsFor(context);
  const used = await kiosk.countPaired(tx, mode, excludeId);
  if (used >= policy.limits[mode]) throw new DeviceLimitError(mode, used, policy.limits[mode]);
}

export async function issuePairing(
  session: ResolvedSession,
  value: { name: string; mode: "order" | "display" },
  meta?: ClientMeta,
) {
  assertAuthorized(accountAccess(session), "device.manage");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    try {
      return await withBooth(boothContext(session), async (tx) => {
        await kiosk.lockDeviceSlots(tx);
        await assertDeviceSlot(tx, session.boothId, value.mode);
        const row = await kiosk.createPairing(tx, { ...value, code, expiresAt: new Date(Date.now() + 5 * 60 * 1000) });
        if (!row) throw new DomainError("연결 코드를 만들지 못했습니다.", { code: "PAIRING_CREATE_FAILED", status: 500 });
        await writeAudit(tx, {
          actor: boothContext(session), action: "kiosk.pairing_issued", targetType: "kiosk", targetId: row.id,
          before: { pendingDeviceIds: row.replacedIds },
          after: { name: value.name, mode: value.mode, replacedDeviceIds: row.replacedIds }, meta,
        });
        return { ...row, code };
      });
    } catch (error) {
      if (!isUniqueViolation(error, "kiosk_pairing_uq") || attempt === 2) throw error;
    }
  }
  throw new DomainError("연결 코드를 만들지 못했습니다.", { code: "PAIRING_CREATE_FAILED", status: 500 });
}

export async function changeDeviceMode(session: ResolvedSession, id: string, mode: "order" | "display", meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "device.manage");
  return withBooth(boothContext(session), async (tx) => {
    await kiosk.lockDeviceSlots(tx);
    const before = await kiosk.getForUpdate(tx, id);
    if (before.mode !== mode) await assertDeviceSlot(tx, session.boothId, mode, id);
    const row = await kiosk.updateMode(tx, id, mode);
    if (!row) throw new ConflictError("기기를 찾을 수 없습니다.");
    await writeAudit(tx, {
      actor: boothContext(session), action: "kiosk.mode_changed", targetType: "kiosk", targetId: id,
      before: { mode: before.mode }, after: { mode }, meta,
    });
    return row;
  });
}

export async function revokeDevice(session: ResolvedSession, id: string, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "device.manage");
  return withBooth(boothContext(session), async (tx) => {
    const row = await kiosk.revoke(tx, id);
    if (!row) throw new ConflictError("이미 해제된 기기입니다.");
    await writeAudit(tx, {
      actor: boothContext(session), action: "kiosk.revoked", targetType: "kiosk", targetId: id,
      before: { revoked: false }, after: { revoked: true }, meta,
    });
    return row;
  });
}
