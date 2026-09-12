"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  CART_STORAGE_KEY,
  IDLE_MS,
  changeQuantity,
  emptyCart,
  reconcileCart,
  restoreCart,
  type CartLine,
  type CartState,
  type CatalogItem,
} from "@/lib/kiosk/cart";
import type { OrderInput } from "@/lib/kiosk/order-input";
export type { CartLine } from "@/lib/kiosk/cart";

type CartValue = CartState & {
  ready: boolean;
  totalCount: number;
  totalAmount: number;
  notice: string;
  setQuantity: (item: Omit<CartLine, "quantity">, quantity: number) => void;
  clear: () => void;
  sync: (scope: string, items: CatalogItem[]) => void;
  begin: (method: "transfer" | "cash") => OrderInput;
  reject: () => void;
  complete: (id: string) => void;
  holdIdle: (busy: boolean) => void;
};

const CartContext = createContext<CartValue | null>(null);

export function KioskCartProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<CartState>(() => emptyCart());
  const current = useRef(state);
  const busy = useRef(false);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const path = usePathname();
  const router = useRouter();
  const holdIdle = useCallback((value: boolean) => { busy.current = value; }, []);
  const commit = useCallback((next: CartState, mustPersist = false) => {
    try {
      sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify(next));
    } catch {
      if (mustPersist)
        throw new Error(
          "이 브라우저에서 주문 복구 정보를 저장할 수 없어요. 운영자에게 문의해 주세요.",
        );
    }
    current.current = next;
    setState(next);
  }, []);
  useEffect(() => {
    const restored = (() => {
      try {
        return restoreCart(sessionStorage.getItem(CART_STORAGE_KEY));
      } catch {
        return emptyCart();
      }
    })();
    current.current = restored;
    setState(restored);
    setReady(true);
  }, []);
  const clear = useCallback(() => {
    if (!current.current.attempt) {
      commit(emptyCart(current.current.scope));
      setNotice("");
    }
  }, [commit]);
  useEffect(() => {
    if (!ready) return;
    const touch = () => {
      const value = current.current;
      if (!value.attempt && !busy.current && Date.now() - value.touchedAt >= IDLE_MS) {
        clear();
        if (path === "/k/cart" || path === "/k/done") router.replace("/k/menu");
        return;
      }
      if (Date.now() - value.touchedAt > 1000)
        commit({ ...value, touchedAt: Date.now() });
    };
    const timer = window.setInterval(() => {
      const value = current.current;
      if (busy.current || value.attempt || Date.now() - value.touchedAt < IDLE_MS) return;
      if (value.lines.length || value.receiptId || path === "/k/done") {
        clear();
        if (path !== "/k/menu") router.replace("/k/menu");
      }
    }, 1000);
    window.addEventListener("pointerdown", touch, { passive: true, capture: true });
    window.addEventListener("keydown", touch, true);
    window.addEventListener("input", touch, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", touch, true);
      window.removeEventListener("keydown", touch, true);
      window.removeEventListener("input", touch, true);
    };
  }, [ready, path, router, clear, commit]);
  useEffect(() => {
    if (!ready) return;
    if (path === "/k/pair" || path === "/k/display") {
      if(path === "/k/display" && current.current.attempt)return;
      commit(emptyCart());
      return;
    }
    if (current.current.attempt && path !== "/k/cart")
      router.replace("/k/cart");
  }, [path, ready, commit, router]);
  const sync = useCallback(
    (scope: string, items: CatalogItem[]) => {
      const previous = current.current;
      if (
        previous.attempt &&
        (!scope || previous.scope.split(":")[0] === scope.split(":")[0])
      )
        return;
      if (previous.scope !== scope) {
        commit(emptyCart(scope));
        setNotice(
          previous.lines.length
            ? "영업 정보가 바뀌어 장바구니를 비웠어요."
            : "",
        );
        return;
      }
      if (previous.attempt) return;
      const lines = reconcileCart(previous.lines, items);
      if (
        lines.length !== previous.lines.length ||
        lines.some((line, i) => {
          const old = previous.lines[i];
          return (
            !old ||
            line.id !== old.id ||
            line.name !== old.name ||
            line.price !== old.price ||
            line.quantity !== old.quantity ||
            line.imageUrl !== old.imageUrl
          );
        })
      ) {
        commit({ ...previous, lines });
        setNotice(
          "메뉴 정보가 바뀌었어요. 품절 메뉴를 빼고 최신 가격을 반영했습니다.",
        );
      }
    },
    [commit],
  );
  const value = useMemo<CartValue>(
    () => ({
      ...state,
      ready,
      notice,
      totalCount: state.lines.reduce((n, l) => n + l.quantity, 0),
      totalAmount: state.lines.reduce((n, l) => n + l.price * l.quantity, 0),
      clear,
      sync,
      holdIdle,
      setQuantity(item, quantity) {
        if (current.current.attempt) return;
        commit({
          ...current.current,
          lines: changeQuantity(current.current.lines, item, quantity),
          receiptId: null,
          touchedAt: Date.now(),
        });
      },
      begin(method) {
        const previous = current.current;
        if (previous.attempt) return previous.attempt;
        const attempt: OrderInput = {
          paymentMethod: method,
          idempotencyKey: crypto.randomUUID(),
          lines: previous.lines.map((l) => ({
            menuItemId: l.id,
            quantity: l.quantity,
            expectedPrice: l.price,
          })),
        };
        commit({ ...previous, attempt, touchedAt: Date.now() }, true);
        return attempt;
      },
      reject() {
        commit({ ...current.current, attempt: null });
      },
      complete(id) {
        commit({
          ...current.current,
          lines: [],
          attempt: null,
          receiptId: id,
          touchedAt: Date.now(),
        });
      },
    }),
    [state, ready, notice, commit, clear, sync, holdIdle],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useKioskCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("KioskCartProvider가 필요합니다.");
  return value;
}

export function CartCatalog({
  scope,
  items,
}: {
  scope: string;
  items: CatalogItem[];
}) {
  const { ready, sync, notice } = useKioskCart();
  useEffect(() => {
    if (ready) sync(scope, items);
  }, [ready, sync, scope, items]);
  return notice ? (
    <p
      role="status"
      className="mb-4 rounded-lg bg-brand-50 p-3 text-sm text-brand-800"
    >
      {notice}
    </p>
  ) : null;
}
