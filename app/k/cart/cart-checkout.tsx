"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, Landmark, Minus, Plus, ShoppingBag } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { CartCatalog, useKioskCart } from "../cart-store";
import type { CatalogItem } from "@/lib/kiosk/cart";
import { useKioskStatus } from "../use-kiosk-status";
import { createKioskOrderAction } from "./actions";

export function CartCheckout({
  transferAvailable,
  items: initialItems,
  scope,
  open,
}: {
  transferAvailable: boolean;
  items: CatalogItem[];
  scope: string;
  open: boolean;
}) {
  const cart = useKioskCart();
  const router = useRouter();
  const [method, setMethod] = useState<"transfer" | "cash" | null>(null);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const { status, disconnected, reload } = useKioskStatus("order", {
    menu: true,
    interval: 5000,
  });
  const items = status?.items ?? initialItems;

  const priceSignature = cart.lines.map(line => `${line.id}:${line.price}`).join("|");
  useEffect(() => { if (!cart.attempt) setMethod(null); }, [priceSignature, cart.attempt]);
  const [pending, startTransition] = useTransition();
  const locked = pending || Boolean(cart.attempt);
  useEffect(() => {
    if (cart.ready && cart.receiptId)
      router.replace(`/k/done?order=${cart.receiptId}`);
  }, [cart.ready, cart.receiptId, router]);
  if (!cart.ready) return <p role="status">장바구니를 확인하고 있어요</p>;
  const submit = () => {
    if (submitting.current || (!method && !cart.attempt)) return;
    if (!navigator.onLine) {
      setError("인터넷 연결 후 같은 주문을 다시 확인해 주세요.");
      return;
    }
    submitting.current = true;
    setError("");
    startTransition(async () => {
      try {
        const attempt = cart.begin(method ?? cart.attempt!.paymentMethod);
        const result = await createKioskOrderAction(attempt);
        if (!result.ok) {
          setError(result.error);
          if (result.reauth) {
            cart.reject();
            cart.clear();
            router.replace("/k/pair");
          } else if (!result.uncertain) {
            cart.reject();
            reload();
            router.refresh();
          }
          return;
        }
        cart.complete(result.orderId);
        router.replace(`/k/done?order=${result.orderId}`);
      } catch (e) {
        setError(
          e instanceof Error && e.message.includes("저장할 수")
            ? e.message
            : "주문 결과를 확인하지 못했어요. 같은 주문을 다시 확인해 주세요.",
        );
      } finally {
        submitting.current = false;
      }
    });
  };
  if (cart.receiptId)
    return <p role="status">주문이 접수됐어요. 결제 안내로 이동하고 있어요.</p>;
  if (cart.lines.length === 0 && !cart.attempt)
    return (
      <Card>
        <EmptyState
          icon={ShoppingBag}
          title="장바구니가 비어 있어요"
          description="메뉴를 담은 뒤 다시 와 주세요."
          action={
            <Link
              href="/k/menu"
              className="inline-flex h-12 items-center rounded-md bg-brand-700 px-5 font-semibold text-white"
            >
              메뉴 보기
            </Link>
          }
        />
      </Card>
    );
  return (
    <div className="space-y-5">
      <CartCatalog scope={status?.scope || scope} items={items} />
      {error && (
        <p role="alert" className="rounded-lg bg-danger-bg p-4 text-danger">
          {error}
        </p>
      )}
      {cart.attempt && (
        <p role="status" className="rounded-lg bg-brand-50 p-4 text-brand-800">
          이 주문의 접수 여부를 확인하고 있어요. 수량을 바꾸거나 새 주문을
          만들지 않고 같은 주문을 다시 확인합니다.
        </p>
      )}
      {disconnected && (
        <p role="status" className="text-danger">
          연결을 확인하고 있어요. 주문 결과 확인은 연결 후 다시 시도해 주세요.
        </p>
      )}
      {!(status?.available ?? open) && !cart.attempt && (
        <p role="alert" className="text-danger">
          지금은 주문을 받지 않아요. 메뉴 화면에서 영업 상태를 확인해 주세요.
        </p>
      )}
      <Card className="divide-y divide-ink-100 p-0">
        {cart.lines.map((line) => (
          <div key={line.id} className="flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-bold text-ink-900">{line.name}</p>
              <p className="tnum mt-1 text-sm text-ink-600">
                {formatWon(line.price * line.quantity)}
              </p>
            </div>
            <button
              type="button"
              className="touch flex items-center justify-center"
              onClick={() => cart.setQuantity(line, line.quantity - 1)}
              disabled={locked}
              aria-label={`${line.name} 하나 빼기`}
            >
              <Minus size={20} />
            </button>
            <span className="tnum w-7 text-center font-bold">
              {line.quantity}
            </span>
            <button
              type="button"
              className="touch flex items-center justify-center rounded-full bg-brand-700 text-white"
              onClick={() => cart.setQuantity(line, line.quantity + 1)}
              disabled={locked || line.quantity >= 99 || cart.totalCount >= 500}
              aria-label={`${line.name} 하나 더하기`}
            >
              <Plus size={20} />
            </button>
          </div>
        ))}
      </Card>
      <div className="flex items-center justify-between px-1">
        <span className="text-lg font-semibold text-ink-700">합계</span>
        <strong className="tnum text-3xl text-ink-900">
          {formatWon(cart.totalAmount)}
        </strong>
      </div>
      <fieldset disabled={locked}>
        <legend className="mb-3 text-lg font-bold text-ink-900">
          어떻게 결제할까요?
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <PaymentButton
            selected={(cart.attempt?.paymentMethod ?? method) === "transfer"}
            disabled={locked || !transferAvailable}
            icon={Landmark}
            title="계좌이체"
            description={
              transferAvailable ? "스마트폰으로 직접 송금" : "부스 계좌 준비 중"
            }
            onClick={() => setMethod("transfer")}
          />
          <PaymentButton
            selected={(cart.attempt?.paymentMethod ?? method) === "cash"}
            disabled={locked}
            icon={Banknote}
            title="현금"
            description="부스에 직접 내기"
            onClick={() => setMethod("cash")}
          />
        </div>
      </fieldset>
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={
          pending ||
          (!cart.attempt &&
            (!method ||
              !(status?.available ?? open) ||
              (method === "transfer" && !transferAvailable)))
        }
        loading={pending}
        loadingText="주문 확인 중"
        onClick={submit}
      >
        {cart.attempt ? "같은 주문 다시 확인" : "주문하기"}
      </Button>
      <p className="text-center text-xs leading-relaxed text-ink-600">
        부스벨은 결제를 받거나 대신 송금하지 않습니다. 결제는 부스에 직접
        해주세요.
      </p>
    </div>
  );
}

function PaymentButton({
  selected,
  disabled,
  icon: Icon,
  title,
  description,
  onClick,
}: {
  selected: boolean;
  disabled?: boolean;
  icon: typeof Landmark;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      className={`min-h-28 rounded-xl border-2 p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${selected ? "border-brand-700 bg-brand-50" : "border-ink-200 bg-white"}`}
    >
      <Icon className="text-brand-700" size={26} />
      <span className="mt-3 block text-lg font-bold text-ink-900">{title}</span>
      <span className="mt-1 block text-sm text-ink-600">{description}</span>
    </button>
  );
}
