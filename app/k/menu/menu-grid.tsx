"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShoppingBag } from "lucide-react";
import { Card, EmptyState } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { CartCatalog, useKioskCart } from "../cart-store";
import { useKioskStatus } from "../use-kiosk-status";
import { KioskUnavailable } from "../kiosk-unavailable";

type Menu = {
  id: string;
  name: string;
  price: number;
  description: string | null;
  imageUrl: string | null;
  isSoldOut: boolean;
};

export function MenuGrid({
  items: initialItems,
  scope,
  boothName,
}: {
  items: Menu[];
  scope: string;
  boothName: string;
}) {
  const cart = useKioskCart();
  const router = useRouter();
  const { status, disconnected } = useKioskStatus("order", { menu: true });
  const items = status?.items ?? initialItems;
  useEffect(() => {
    if (cart.ready && cart.receiptId)
      router.replace(`/k/done?order=${cart.receiptId}`);
  }, [cart.ready, cart.receiptId, router]);
  if (status && !status.available)
    return (
      <KioskUnavailable
        poll={false}
        boothName={boothName}
        reason={status.reason}
      />
    );
  if (!cart.ready) return <p role="status">메뉴를 준비하고 있어요</p>;
  const quantity = (id: string) =>
    cart.lines.find((line) => line.id === id)?.quantity ?? 0;
  return (
    <main className="mx-auto min-h-dvh max-w-[1100px] px-3 pb-6 pt-4 sm:px-6">
      <header className="mb-5">
        <p className="text-sm font-semibold text-brand-700">{boothName}</p>
        <h1 className="mt-1 text-3xl font-bold text-ink-900">
          메뉴를 골라 주세요
        </h1>
      </header>
      <CartCatalog scope={status?.scope || scope} items={items} />
      <div
        className="mb-4 rounded-xl bg-brand-700 px-4 py-3 text-center font-bold text-white"
        role="status"
      >
        {disconnected
          ? "연결을 확인하고 있어요 · 주문 전 다시 확인해 주세요"
          : status?.calls.length
            ? `준비됐어요 · ${status.calls.map((c) => `${c.queueNumber}번`).join(" · ")}`
            : "준비된 주문 번호가 여기에 표시돼요"}
      </div>
      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={ShoppingBag}
            title="아직 등록된 메뉴가 없어요"
            description="잠시 뒤 다시 확인해 주세요."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => {
            const count = quantity(item.id);
            const base = {
              id: item.id,
              name: item.name,
              price: item.price,
              imageUrl: item.imageUrl,
            };
            return (
              <article
                key={item.id}
                className={`overflow-hidden rounded-xl border bg-white shadow-sm ${count ? "border-2 border-brand-700" : "border-ink-100"} ${item.isSoldOut ? "opacity-55" : ""}`}
              >
                <button
                  type="button"
                  className={`block w-full disabled:cursor-not-allowed ${item.imageUrl ? "text-left" : "text-center"}`}
                  disabled={
                    item.isSoldOut ||
                    count >= 99 ||
                    cart.totalCount >= 500 ||
                    Boolean(cart.attempt)
                  }
                  onClick={() => cart.setQuantity(base, count + 1)}
                  aria-label={`${item.name} 담기`}
                >
                  {item.imageUrl ? (
                    <>
                      <div className="aspect-[4/3] w-full bg-ink-50">
                        <img
                          src={item.imageUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover"
                        />
                      </div>
                      <div className="p-3">
                        <MenuName item={item} />
                        <p className="tnum mt-2 text-base font-semibold text-brand-700 sm:text-lg">
                          {formatWon(item.price)}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="flex min-h-44 flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-white p-5 sm:min-h-52">
                      {item.isSoldOut && (
                        <span className="mb-3 rounded-full bg-ink-100 px-3 py-1 text-xs font-bold text-ink-600">
                          품절
                        </span>
                      )}
                      <h2 className="text-2xl font-black leading-snug text-ink-900 sm:text-3xl">
                        {item.name}
                      </h2>
                      <p className="tnum mt-3 text-lg font-bold text-brand-700 sm:text-xl">
                        {formatWon(item.price)}
                      </p>
                    </div>
                  )}
                </button>
                {count > 0 && (
                  <div className="flex items-center justify-center gap-4 border-t border-brand-100 bg-brand-50 p-2">
                    <button
                      type="button"
                      className="touch flex items-center justify-center rounded-full bg-white text-brand-700"
                      onClick={() => cart.setQuantity(base, count - 1)}
                      aria-label={`${item.name} 하나 빼기`}
                    >
                      <Minus size={20} />
                    </button>
                    <span className="tnum min-w-6 text-center text-lg font-bold">
                      {count}
                    </span>
                    <button
                      type="button"
                      className="touch flex items-center justify-center rounded-full bg-brand-700 text-white"
                      onClick={() => cart.setQuantity(base, count + 1)}
                      disabled={
                        item.isSoldOut ||
                        count >= 99 ||
                        cart.totalCount >= 500 ||
                        Boolean(cart.attempt)
                      }
                      aria-label={`${item.name} 하나 더하기`}
                    >
                      <Plus size={20} />
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {cart.totalCount > 0 && (
        <button
          type="button"
          onClick={cart.clear}
          disabled={Boolean(cart.attempt)}
          className="mt-5 min-h-12 font-semibold text-ink-600"
        >
          선택 모두 지우기
        </button>
      )}
      {cart.totalCount > 0 && (
        <div className="sticky bottom-4 z-20 mt-6">
          <div className="mx-auto flex max-w-xl items-center gap-3 rounded-xl bg-ink-900 p-3 pl-5 text-white shadow-xl">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink-200">{cart.totalCount}개 담음</p>
              <p className="tnum text-lg font-bold">
                {formatWon(cart.totalAmount)}
              </p>
            </div>
            <Link
              href="/k/cart"
              className="flex h-14 items-center justify-center rounded-md bg-brand-700 px-6 text-base font-bold text-white"
            >
              주문하기
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}

function MenuName({ item }: { item: Pick<Menu, "name" | "isSoldOut"> }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <h2 className="text-lg font-bold leading-snug text-ink-900 sm:text-xl">
        {item.name}
      </h2>
      {item.isSoldOut && (
        <span className="rounded bg-ink-100 px-2 py-1 text-xs font-bold text-ink-600">
          품절
        </span>
      )}
    </div>
  );
}
