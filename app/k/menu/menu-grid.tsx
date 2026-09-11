"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ImageIcon, Minus, Plus, ShoppingBag } from "lucide-react";
import { Card, EmptyState } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { useKioskCart } from "../cart-store";

type Menu = { id: string; name: string; price: number; description: string | null; imageUrl: string | null; isSoldOut: boolean };

export function MenuGrid({ items }: { items: Menu[] }) {
  const cart = useKioskCart();
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), 2_000);
    return () => window.clearInterval(timer);
  }, [router]);
  useEffect(() => {
    if (cart.lines.length === 0) return;
    const timer = window.setTimeout(cart.clear, 60_000);
    return () => window.clearTimeout(timer);
  }, [cart.lines, cart.clear]);
  const quantity = (id: string) => cart.lines.find((line) => line.id === id)?.quantity ?? 0;
  return (
    <>
      {items.length === 0 ? <Card><EmptyState icon={ShoppingBag} title="아직 등록된 메뉴가 없어요" description="잠시 뒤 다시 확인해 주세요." /></Card> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => {
            const count = quantity(item.id);
            const base = { id: item.id, name: item.name, price: item.price, imageUrl: item.imageUrl };
            return (
              <article key={item.id} className={`overflow-hidden rounded-xl border bg-white shadow-sm ${count ? "border-2 border-brand-700" : "border-ink-100"} ${item.isSoldOut ? "opacity-55" : ""}`}>
                <button type="button" className="block w-full text-left disabled:cursor-not-allowed" disabled={item.isSoldOut} onClick={() => cart.setQuantity(base, count + 1)} aria-label={`${item.name} 담기`}>
                  <div className="aspect-[4/3] w-full bg-ink-50">{item.imageUrl ? <img src={item.imageUrl} alt="" className="size-full object-cover" /> : <div className="flex size-full items-center justify-center text-ink-300"><ImageIcon size={32} /></div>}</div>
                  <div className="p-3"><div className="flex items-start justify-between gap-2"><h2 className="text-lg font-bold leading-snug text-ink-900 sm:text-xl">{item.name}</h2>{item.isSoldOut && <span className="rounded bg-ink-100 px-2 py-1 text-xs font-bold text-ink-600">품절</span>}</div><p className="tnum mt-2 text-base font-semibold text-brand-700 sm:text-lg">{formatWon(item.price)}</p></div>
                </button>
                {count > 0 && <div className="flex items-center justify-center gap-4 border-t border-brand-100 bg-brand-50 p-2"><button type="button" className="touch flex items-center justify-center rounded-full bg-white text-brand-700" onClick={() => cart.setQuantity(base, count - 1)} aria-label={`${item.name} 하나 빼기`}><Minus size={20} /></button><span className="tnum min-w-6 text-center text-lg font-bold">{count}</span><button type="button" className="touch flex items-center justify-center rounded-full bg-brand-700 text-white" onClick={() => cart.setQuantity(base, count + 1)} aria-label={`${item.name} 하나 더하기`}><Plus size={20} /></button></div>}
              </article>
            );
          })}
        </div>
      )}
      {cart.totalCount > 0 && <div className="sticky bottom-4 z-20 mt-6"><div className="mx-auto flex max-w-xl items-center gap-3 rounded-xl bg-ink-900 p-3 pl-5 text-white shadow-xl"><div className="min-w-0 flex-1"><p className="text-sm text-ink-200">{cart.totalCount}개 담음</p><p className="tnum text-lg font-bold">{formatWon(cart.totalAmount)}</p></div><Link href="/k/cart" className="flex h-14 items-center justify-center rounded-md bg-brand-700 px-6 text-base font-bold text-white">주문하기</Link></div></div>}
    </>
  );
}
