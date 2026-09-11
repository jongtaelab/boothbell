"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { boothContext, requireOwner } from "@/lib/auth";
import { kiosk } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";

export type DeviceActionResult = { ok: true } | { ok: false; error: string };

const deviceSchema = z.object({
  name: z.string().trim().min(1, "기기 이름을 적어 주세요").max(40, "기기 이름은 40자까지 적을 수 있어요"),
  mode: z.enum(["order", "display"]),
});

function writable(status: string): DeviceActionResult | null {
  return status === "setup" || status === "active" ? null : { ok: false, error: "지금은 기기를 바꿀 수 없습니다" };
}

export async function createDeviceAction(input: unknown): Promise<DeviceActionResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = deviceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요" };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    try {
      await withBooth(boothContext(session), (tx) => kiosk.createPairing(tx, {
        ...parsed.data,
        code,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      }));
      revalidatePath("/app/devices");
      return { ok: true };
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
  return { ok: false, error: "연결 코드를 만들지 못했습니다" };
}

export async function changeDeviceModeAction(id: string, mode: string): Promise<DeviceActionResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.object({ id: z.string().uuid(), mode: z.enum(["order", "display"]) }).safeParse({ id, mode });
  if (!parsed.success) return { ok: false, error: "기기 정보를 다시 확인해 주세요" };
  const row = await withBooth(boothContext(session), (tx) => kiosk.updateMode(tx, parsed.data.id, parsed.data.mode));
  if (!row) return { ok: false, error: "기기를 찾을 수 없습니다" };
  revalidatePath("/app/devices");
  return { ok: true };
}

export async function revokeDeviceAction(id: string): Promise<DeviceActionResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "기기를 찾을 수 없습니다" };
  const row = await withBooth(boothContext(session), (tx) => kiosk.revoke(tx, parsed.data));
  if (!row) return { ok: false, error: "이미 해제된 기기입니다" };
  revalidatePath("/app/devices");
  return { ok: true };
}
