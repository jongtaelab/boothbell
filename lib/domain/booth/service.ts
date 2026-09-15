import "server-only";

import type { ClientMeta, ResolvedSession } from "@/lib/auth";
import { accountAccess, boothContext } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { encrypt } from "@/lib/crypto";
import { DomainError } from "@/lib/db/context";
import { booth } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { assertAuthorized } from "@/lib/policy";

export type BoothSettingsInput = {
  name: string;
  accountHolder: string;
  bankName: string;
  accountNumber: string;
  orderSteps: 1 | 2 | 3;
  listMode: "scroll" | "pages";
  pageSize: number;
  notifyEnabled: boolean;
};

export async function saveBoothSettings(session: ResolvedSession, value: BoothSettingsInput, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "booth.settings.write");
  assertAuthorized(accountAccess(session), "booth.payment.write");
  return withBooth(boothContext(session), async (tx) => {
    const current = await booth.settings(tx, true);
    if (!current) throw new DomainError("부스를 찾을 수 없습니다.", { code: "BOOTH_NOT_FOUND", status: 404 });
    const updated = await booth.updateSettings(tx, current.id, {
      name: value.name,
      accountHolder: value.accountHolder,
      bankName: value.bankName,
      accountNumberEnc: encrypt(value.accountNumber),
      orderSteps: value.orderSteps,
      listMode: value.listMode,
      pageSize: value.pageSize,
      notifyEnabled: value.notifyEnabled,
    });
    await writeAudit(tx, {
      actor: boothContext(session), action: "booth.settings_updated", targetType: "booth", targetId: current.id,
      before: {
        name: current.name, accountHolder: current.accountHolder, bankName: current.bankName,
        orderSteps: current.orderSteps, listMode: current.listMode, pageSize: current.pageSize,
        notifyEnabled: current.notifyEnabled, paymentDetailsConfigured: Boolean(current.accountNumberEnc),
      },
      after: {
        name: value.name, accountHolder: value.accountHolder, bankName: value.bankName,
        orderSteps: value.orderSteps, listMode: value.listMode, pageSize: value.pageSize,
        notifyEnabled: value.notifyEnabled, paymentDetailsConfigured: true,
      },
      meta,
    });
    return updated;
  });
}

export async function activateBooth(session: ResolvedSession, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "booth.settings.write");
  return withBooth(boothContext(session), async (tx) => {
    const row = await booth.activateWhenReady(tx);
    await writeAudit(tx, {
      actor: boothContext(session), action: "booth.activated", targetType: "booth", targetId: row.id,
      before: { status: "setup" }, after: { status: "active" }, meta,
    });
    return row;
  });
}
