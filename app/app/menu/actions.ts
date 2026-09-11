"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { boothContext, requireAccount, requireOwner } from "@/lib/auth";
import { menu } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";

export type MenuActionResult = { ok: true } | { ok: false; error: string };

const itemSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "메뉴 이름을 적어 주세요").max(60, "메뉴 이름은 60자까지 적을 수 있어요"),
  price: z.coerce.number().int().min(0, "가격은 0원 이상이어야 해요").max(10_000_000, "가격을 다시 확인해 주세요"),
  description: z.string().trim().max(200, "설명은 200자까지 적을 수 있어요").optional(),
});

function writable(status: string): MenuActionResult | null {
  return status === "setup" || status === "active" ? null : { ok: false, error: "지금은 메뉴를 바꿀 수 없습니다" };
}

export async function saveMenuAction(input: unknown): Promise<MenuActionResult> {
  const session = await requireAccount();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요" };
  await withBooth(boothContext(session), async (tx) => {
    if (parsed.data.id) await menu.update(tx, parsed.data.id, parsed.data);
    else await menu.create(tx, parsed.data);
  });
  revalidatePath("/app/menu");
  return { ok: true };
}
export async function toggleSoldOutAction(id: string, isSoldOut: boolean): Promise<MenuActionResult> {
  const session = await requireAccount();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "메뉴를 찾을 수 없습니다" };
  await withBooth(boothContext(session), (tx) => menu.toggleSoldOut(tx, validId.data, isSoldOut));
  revalidatePath("/app/menu");
  return { ok: true };
}

export async function moveMenuAction(ids: string[]): Promise<MenuActionResult> {
  const session = await requireAccount();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const parsed = z.array(z.string().uuid()).max(500).safeParse(ids);
  if (!parsed.success || new Set(parsed.data).size !== parsed.data.length) return { ok: false, error: "메뉴 순서를 다시 불러와 주세요" };
  await withBooth(boothContext(session), (tx) => menu.reorder(tx, parsed.data));
  revalidatePath("/app/menu");
  return { ok: true };
}

export async function archiveMenuAction(id: string): Promise<MenuActionResult> {
  const session = await requireOwner();
  const blocked = writable(session.boothStatus);
  if (blocked) return blocked;
  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "메뉴를 찾을 수 없습니다" };
  await withBooth(boothContext(session), (tx) => menu.archive(tx, validId.data));
  revalidatePath("/app/menu");
  return { ok: true };
}
