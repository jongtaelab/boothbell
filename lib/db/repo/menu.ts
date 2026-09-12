import { and, asc, eq, sql } from "drizzle-orm";
import { menuItem } from "../schema";
import type { Tx } from "../tx";
import { ConflictError } from "../context";

export async function lockMenu(tx: Tx) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:menu:' || current_setting('app.booth_id', true), 0))`);
}

export async function getForUpdate(tx: Tx, id: string) {
  const [row] = await tx.select().from(menuItem).where(and(eq(menuItem.id, id), eq(menuItem.isActive, true))).for("update").limit(1);
  if (!row) throw new ConflictError("메뉴를 찾을 수 없습니다.");
  return row;
}

/** 손님 화면 (K1) — 판매중인 것만. 품절도 보여주되 회색으로 처리한다. */
export async function listForKiosk(tx: Tx) {
  return tx.select().from(menuItem)
    .where(eq(menuItem.isActive, true))
    .orderBy(asc(menuItem.sortOrder), asc(menuItem.createdAt));
}

/** 운영자 화면 (B3) */
export async function listForAdmin(tx: Tx) {
  return tx.select().from(menuItem)
    .where(eq(menuItem.isActive, true))
    .orderBy(asc(menuItem.sortOrder), asc(menuItem.id));
}

/** 품절 토글 — 누르는 즉시 반영. 저장 버튼이 없다. */
export async function toggleSoldOut(tx: Tx, id: string, isSoldOut: boolean) {
  const [row] = await tx.update(menuItem).set({ isSoldOut })
    .where(eq(menuItem.id, id)).returning();
  return row;
}

export async function create(tx: Tx, values: { name: string; price: number; description?: string | null }) {
  const [last] = await tx.select({ next: sql<number>`coalesce(max(${menuItem.sortOrder}), -1) + 1` }).from(menuItem);
  const [row] = await tx.insert(menuItem).values({
    boothId: sql`current_setting('app.booth_id', true)::uuid`,
    name: values.name,
    price: values.price,
    description: values.description || null,
    sortOrder: last?.next ?? 0,
  }).returning();
  return row ?? null;
}

export async function update(tx: Tx, id: string, values: { name: string; price: number; description?: string | null }) {
  const [row] = await tx.update(menuItem).set({
    name: values.name,
    price: values.price,
    description: values.description || null,
  }).where(and(eq(menuItem.id, id), eq(menuItem.isActive, true))).returning();
  return row ?? null;
}

export async function reorder(tx: Tx, orderedIds: string[]) {
  const current = await tx.select({ id: menuItem.id }).from(menuItem)
    .where(eq(menuItem.isActive, true));
  const expected = new Set(current.map((row) => row.id));
  if (expected.size !== orderedIds.length || orderedIds.some((id) => !expected.has(id))) {
    throw new ConflictError("메뉴 목록이 바뀌었습니다. 새로고침한 뒤 다시 정렬해 주세요.");
  }
  for (const [sortOrder, id] of orderedIds.entries()) {
    await tx.update(menuItem).set({ sortOrder }).where(and(eq(menuItem.id, id), eq(menuItem.isActive, true)));
  }
}

/** 소프트 삭제 — 과거 주문이 참조하므로 하드 삭제하지 않는다 */
export async function archive(tx: Tx, id: string) {
  const [row] = await tx.update(menuItem).set({ isActive: false })
    .where(and(eq(menuItem.id, id), eq(menuItem.isActive, true)))
    .returning({ id: menuItem.id });
  return row ?? null;
}
