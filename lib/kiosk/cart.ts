import { z } from "zod";
import { orderInputSchema } from "./order-input";

export const CART_STORAGE_KEY = "bb-buyer-cart-v1";
export const IDLE_MS = 60_000;
const lineSchema = z.object({
  id: z.string().uuid(),
  name: z.string().max(200),
  price: z.number().int().min(0).max(100_000_000),
  quantity: z.number().int().min(1).max(99),
  imageUrl: z.string().max(2048).nullable(),
});
export type CartLine = z.infer<typeof lineSchema>;
export type CatalogItem = Omit<CartLine, "quantity"> & { isSoldOut: boolean };
const cartSchema = z.object({
  version: z.literal(1),
  scope: z.string().max(200),
  touchedAt: z.number().finite(),
  lines: z.array(lineSchema).max(100),
  attempt: orderInputSchema.nullable(),
  receiptId: z.string().uuid().nullable(),
});
export type CartState = z.infer<typeof cartSchema>;
export const emptyCart = (scope = "", now = Date.now()): CartState => ({
  version: 1,
  scope,
  touchedAt: now,
  lines: [],
  attempt: null,
  receiptId: null,
});

export function restoreCart(raw: string | null, now = Date.now()): CartState {
  try {
    if (raw && raw.length > 500_000) return emptyCart("", now);
    const parsed = cartSchema.safeParse(JSON.parse(raw ?? "null"));
    if (!parsed.success) return emptyCart("", now);
    const value = parsed.data;
    if (
      value.touchedAt > now ||
      new Set(value.lines.map((l) => l.id)).size !== value.lines.length ||
      value.lines.reduce((n, l) => n + l.quantity, 0) > 500
    )
      return emptyCart("", now);
    // An unresolved request survives inactivity so a lost response cannot become a new order.
    if (!value.attempt && now - value.touchedAt >= IDLE_MS)
      return emptyCart(value.scope, now);
    return value;
  } catch {
    return emptyCart("", now);
  }
}

export function reconcileCart(
  lines: CartLine[],
  items: CatalogItem[],
): CartLine[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return lines.flatMap((line) => {
    const item = byId.get(line.id);
    return !item || item.isSoldOut
      ? []
      : [
          {
            id: item.id,
            name: item.name,
            price: item.price,
            imageUrl: item.imageUrl,
            quantity: line.quantity,
          },
        ];
  });
}

export function changeQuantity(
  lines: CartLine[],
  item: Omit<CartLine, "quantity">,
  quantity: number,
): CartLine[] {
  if (!Number.isInteger(quantity)) return lines;
  if (quantity <= 0) return lines.filter((line) => line.id !== item.id);
  const rest = lines.filter((line) => line.id !== item.id);
  const next = Math.min(
    quantity,
    99,
    500 - rest.reduce((sum, line) => sum + line.quantity, 0),
  );
  if (next <= 0 || rest.length >= 100) return lines;
  return lines.some((line) => line.id === item.id)
    ? lines.map((line) =>
        line.id === item.id ? { ...item, quantity: next } : line,
      )
    : [...lines, { ...item, quantity: next }];
}
