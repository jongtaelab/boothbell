"use client";

import { createContext, useContext, useMemo, useState } from "react";

export type CartLine = { id: string; name: string; price: number; quantity: number; imageUrl: string | null };

type CartValue = {
  lines: CartLine[];
  totalCount: number;
  totalAmount: number;
  setQuantity: (item: Omit<CartLine, "quantity">, quantity: number) => void;
  clear: () => void;
};

const CartContext = createContext<CartValue | null>(null);

export function KioskCartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const value = useMemo<CartValue>(() => ({
    lines,
    totalCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    totalAmount: lines.reduce((sum, line) => sum + line.price * line.quantity, 0),
    setQuantity(item, quantity) {
      setLines((current) => quantity <= 0
        ? current.filter((line) => line.id !== item.id)
        : current.some((line) => line.id === item.id)
          ? current.map((line) => line.id === item.id ? { ...line, quantity: Math.min(quantity, 99) } : line)
          : [...current, { ...item, quantity: Math.min(quantity, 99) }]);
    },
    clear: () => setLines([]),
  }), [lines]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useKioskCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error("KioskCartProvider 안에서만 사용할 수 있습니다.");
  return value;
}
