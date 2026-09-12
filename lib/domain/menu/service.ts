import "server-only";

import type { ClientMeta, ResolvedSession } from "@/lib/auth";
import { accountAccess, boothContext } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { ConflictError } from "@/lib/db/context";
import { menu } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { assertAuthorized } from "@/lib/policy";

type MenuValue = { id?: string; name: string; price: number; description?: string };

export async function saveMenu(session: ResolvedSession, value: MenuValue, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "menu.write");
  return withBooth(boothContext(session), async (tx) => {
    const row = value.id ? await menu.update(tx, value.id, value) : await menu.create(tx, value);
    if (!row) throw new ConflictError("메뉴를 찾을 수 없습니다.");
    await writeAudit(tx, {
      actor: boothContext(session), action: value.id ? "menu.updated" : "menu.created",
      targetType: "menu_item", targetId: row.id,
      after: { name: row.name, price: row.price, isSoldOut: row.isSoldOut }, meta,
    });
    return row;
  });
}

export async function setSoldOut(session: ResolvedSession, id: string, isSoldOut: boolean, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "menu.write");
  return withBooth(boothContext(session), async (tx) => {
    const row = await menu.toggleSoldOut(tx, id, isSoldOut);
    if (!row) throw new ConflictError("메뉴를 찾을 수 없습니다.");
    await writeAudit(tx, {
      actor: boothContext(session), action: "menu.sold_out_changed", targetType: "menu_item", targetId: row.id,
      after: { isSoldOut: row.isSoldOut }, meta,
    });
    return row;
  });
}

export async function reorderMenu(session: ResolvedSession, ids: string[], meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "menu.write");
  return withBooth(boothContext(session), async (tx) => {
    await menu.reorder(tx, ids);
    await writeAudit(tx, {
      actor: boothContext(session), action: "menu.reordered", targetType: "menu_item",
      after: { itemCount: ids.length }, meta,
    });
  });
}

export async function archiveMenu(session: ResolvedSession, id: string, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "menu.archive");
  return withBooth(boothContext(session), async (tx) => {
    const row = await menu.archive(tx, id);
    if (!row) throw new ConflictError("메뉴를 찾을 수 없습니다.");
    await writeAudit(tx, {
      actor: boothContext(session), action: "menu.archived", targetType: "menu_item", targetId: id,
      after: { isActive: false }, meta,
    });
  });
}
