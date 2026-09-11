"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, Landmark, Minus, Plus, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, EmptyState } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { useKioskCart } from "../cart-store";
import { createKioskOrderAction } from "./actions";

export function CartCheckout({ transferAvailable }: { transferAvailable: boolean }) {
  const cart = useKioskCart();
  const router = useRouter();
  const [method, setMethod] = useState<"transfer" | "cash" | null>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
  const lines = useMemo(() => cart.lines.map((line) => ({ menuItemId: line.id, quantity: line.quantity })), [cart.lines]);

  if (cart.lines.length === 0) return <Card><EmptyState icon={ShoppingBag} title="장바구니가 비어 있어요" description="메뉴를 담은 뒤 다시 와 주세요." action={<Link href="/k/menu" className="inline-flex h-12 items-center rounded-md bg-brand-700 px-5 font-semibold text-white">메뉴 보기</Link>} /></Card>;

  const submit = () => startTransition(async () => {
    if (!method) return;
    const result = await createKioskOrderAction({ paymentMethod: method, idempotencyKey, lines });
    if (!result.ok) {
      toast.error(result.error);
      if (result.reauth) router.replace("/k/pair");
      else router.refresh();
      return;
    }
    cart.clear();
    router.push(`/k/done?order=${result.orderId}`);
  });

  return (
    <div className="space-y-5">
      <Card className="divide-y divide-ink-100 p-0">
        {cart.lines.map((line) => <div key={line.id} className="flex items-center gap-3 p-4"><div className="min-w-0 flex-1"><p className="font-bold text-ink-900">{line.name}</p><p className="tnum mt-1 text-sm text-ink-600">{formatWon(line.price * line.quantity)}</p></div><button type="button" className="touch flex items-center justify-center" onClick={() => cart.setQuantity(line, line.quantity - 1)} aria-label={`${line.name} 하나 빼기`}><Minus size={20} /></button><span className="tnum w-7 text-center font-bold">{line.quantity}</span><button type="button" className="touch flex items-center justify-center rounded-full bg-brand-700 text-white" onClick={() => cart.setQuantity(line, line.quantity + 1)} aria-label={`${line.name} 하나 더하기`}><Plus size={20} /></button></div>)}
      </Card>
      <div className="flex items-center justify-between px-1"><span className="text-lg font-semibold text-ink-700">합계</span><strong className="tnum text-3xl text-ink-900">{formatWon(cart.totalAmount)}</strong></div>
      <fieldset><legend className="mb-3 text-lg font-bold text-ink-900">어떻게 결제할까요?</legend><div className="grid gap-3 sm:grid-cols-2">
        <PaymentButton selected={method === "transfer"} disabled={!transferAvailable} icon={Landmark} title="계좌이체" description={transferAvailable ? "스마트폰으로 직접 송금" : "부스 계좌 준비 중"} onClick={() => setMethod("transfer")} />
        <PaymentButton selected={method === "cash"} icon={Banknote} title="현금" description="부스에 직접 내기" onClick={() => setMethod("cash")} />
      </div></fieldset>
      <Button type="button" size="lg" className="w-full" disabled={!method} loading={pending} loadingText="주문 확인 중" onClick={submit}>주문하기</Button>
      <p className="text-center text-xs leading-relaxed text-ink-500">부스벨은 결제를 받거나 대신 송금하지 않습니다. 결제는 부스에 직접 해주세요.</p>
    </div>
  );
}

function PaymentButton({ selected, disabled, icon: Icon, title, description, onClick }: { selected: boolean; disabled?: boolean; icon: typeof Landmark; title: string; description: string; onClick: () => void }) {
  return <button type="button" disabled={disabled} onClick={onClick} aria-pressed={selected} className={`min-h-28 rounded-xl border-2 p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${selected ? "border-brand-700 bg-brand-50" : "border-ink-200 bg-white"}`}><Icon className="text-brand-700" size={26} /><span className="mt-3 block text-lg font-bold text-ink-900">{title}</span><span className="mt-1 block text-sm text-ink-600">{description}</span></button>;
}
