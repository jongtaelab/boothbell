import { and, asc, eq } from "drizzle-orm";
import { menuItem } from "../schema";
import type { Tx } from "../tx";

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
    .orderBy(asc(menuItem.sortOrder));
}

/** 품절 토글 — 누르는 즉시 반영. 저장 버튼이 없다. */
export async function toggleSoldOut(tx: Tx, id: string, isSoldOut: boolean) {
  const [row] = await tx.update(menuItem).set({ isSoldOut })
    .where(eq(menuItem.id, id)).returning();
  return row;
}

/** 소프트 삭제 — 과거 주문이 참조하므로 하드 삭제하지 않는다 */
export async function archive(tx: Tx, id: string) {
  await tx.update(menuItem).set({ isActive: false })
    .where(and(eq(menuItem.id, id)));
}
