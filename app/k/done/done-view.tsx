"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Landmark } from "lucide-react";
import { Button, Card, Checkbox, Input, Label } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { saveContactAction } from "./actions";
import { toast } from "sonner";

type DoneOrder = { id: string; queueNumber: number; totalAmount: number; paymentMethod: "transfer" | "cash"; notifyConsent: boolean };
type PaymentInfo = { accountHolder: string | null; bankName: string | null; accountNumber: string; qrImageUrl: string | null; notifyEnabled: boolean };

export function DoneView({ order, payment }: { order: DoneOrder; payment: PaymentInfo }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => router.replace("/k/menu"), 60_000);
    return () => window.clearTimeout(timer);
  }, [router]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payment.accountNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("복사하지 못했습니다. 계좌번호를 길게 눌러 복사해 주세요");
    }
  };
  return (
    <div className="space-y-5">
      <div className="text-center"><div className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-700 text-white"><Check size={27} /></div><p className="mt-4 text-sm font-semibold text-brand-700">주문이 들어갔어요</p><h1 className="tnum mt-1 text-7xl font-black tracking-tight text-ink-900 sm:text-8xl">{order.queueNumber}</h1><p className="mt-2 text-lg font-semibold text-ink-600">대기번호</p></div>
      {order.paymentMethod === "transfer" ? (
        <Card className="p-5 sm:p-7">
          <div className="rounded-xl bg-brand-50 p-4 text-center"><p className="text-sm font-semibold text-brand-700">입금자명을 꼭 이렇게 바꿔 주세요</p><p className="tnum mt-1 text-4xl font-black text-brand-800">{order.queueNumber}</p></div>
          {payment.qrImageUrl && <img src={payment.qrImageUrl} alt="부스 송금 QR" className="mx-auto mt-5 size-48 rounded-xl border border-ink-200 bg-white object-contain p-2" />}
          <div className="mt-5 text-center"><p className="text-sm text-ink-500">직접 송금할 계좌</p><p className="mt-1 text-lg font-bold text-ink-900">{payment.bankName} {payment.accountNumber}</p><p className="mt-1 text-sm text-ink-600">예금주 {payment.accountHolder}</p><Button type="button" variant="ghost" className="mt-3" onClick={copy}>{copied ? <Check size={18} /> : <Copy size={18} />} {copied ? "복사했어요" : "계좌번호 복사"}</Button></div>
          <div className="mt-5 border-t border-ink-100 pt-5 text-center"><p className="text-sm font-semibold text-ink-600">보낼 금액 · 직접 입력해 주세요</p><p className="tnum mt-1 text-4xl font-black text-ink-900">{formatWon(order.totalAmount)}</p></div>
        </Card>
      ) : (
        <Card className="p-7 text-center"><p className="text-lg text-ink-700">부스에</p><p className="tnum mt-2 text-4xl font-black text-ink-900">{formatWon(order.totalAmount)}</p><p className="mt-2 text-xl font-bold text-ink-900">을 직접 내주세요</p><p className="mt-4 text-ink-600">준비되면 번호를 불러드릴게요.</p></Card>
      )}
      {payment.notifyEnabled && !order.notifyConsent ? <ContactForm orderId={order.id} /> : <p className="text-center text-sm text-ink-500">번호가 준비되면 부스 앞 화면에 크게 떠요.</p>}
      <p className="text-center text-sm text-ink-600">환불·주문 문의는 부스에 직접 말씀해 주세요.</p>
      <Button type="button" size="lg" className="w-full" onClick={() => router.replace("/k/menu")}><Landmark size={19} /> 확인 · 다음 손님</Button>
    </div>
  );
}

function ContactForm({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(saveContactAction, {});
  const [consent, setConsent] = useState(false);
  const [phone, setPhone] = useState("");
  const changePhone = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 11);
    setPhone(digits.length <= 3 ? digits : digits.length <= 7 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`);
  };
  if (state.ok) return <Card className="border-brand-100 bg-brand-50 p-4 text-center font-semibold text-brand-800">준비 완료 알림을 신청했어요.</Card>;
  return (
    <Card className="p-5"><h2 className="text-lg font-bold text-ink-900">준비되면 문자로 알려드려요</h2><p className="mt-1 text-sm text-ink-600">못 찾으면 전화드릴 수도 있어요.</p><form action={action} className="mt-4 space-y-3"><input type="hidden" name="orderId" value={orderId} /><label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-ink-600"><Checkbox name="consent" required checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} className="mt-0.5" />준비 완료 문자와 주문 관련 연락에 동의해요 · 7일 후 삭제돼요</label><div><Label htmlFor="phone">휴대전화 번호</Label><Input id="phone" name="phone" className="mt-2" type="tel" inputMode="tel" autoComplete="off" placeholder="010-1234-5678" value={phone} onChange={(event) => changePhone(event.target.value)} disabled={!consent || pending} required /></div>{state.error && <p role="alert" className="text-sm font-medium text-danger">{state.error}</p>}<Button type="submit" variant="outline" className="w-full" loading={pending} loadingText="신청하는 중" disabled={!consent}>문자 알림 신청</Button></form></Card>
  );
}
