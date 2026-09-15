"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Button, Card, Checkbox, Input, Label } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { saveContactAction } from "./actions";
import { useKioskCart } from "../cart-store";
import { useKioskStatus } from "../use-kiosk-status";
import type { OrderStatus } from "@/lib/order-status";
import {
  hideReceiptFromCustomer,
  receiptResetSeconds,
} from "@/lib/kiosk/receipt-flow";

type DoneOrder = {
  id: string;
  status: OrderStatus;
  queueNumber: number;
  totalAmount: number;
  paymentMethod: "transfer" | "cash";
  notifyConsent: boolean;
};
type PaymentInfo = {
  accountHolder: string | null;
  bankName: string | null;
  accountNumber: string;
  qrImageUrl: string | null;
  notifyEnabled: boolean;
};

export function DoneView({
  order,
  payment,
}: {
  order: DoneOrder;
  payment: PaymentInfo;
}) {
  const [remaining, setRemaining] = useState(() =>
    receiptResetSeconds(order.paymentMethod),
  );
  const [autoResetPaused, setAutoResetPaused] = useState(false);
  const cart = useKioskCart();
  const { status, disconnected } = useKioskStatus("order", {
    orderId: order.id,
    interval: 5000,
  });
  const current = status?.order ?? order;
  const awaitingPayment = current.status === "PENDING";
  // 한 번만 떠난다. cart.clear() 가 cart 를 바꾸면 finish 가 새로 만들어지고, remaining 이 0 인 채로
  // 아래 effect 가 다시 돌아 location.replace 를 두 번 불렀다 — 첫 이동이 중단(ERR_ABORTED)된다 (2026-09-15 E2E 에서 발견).
  const finished = useRef(false);
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    window.location.replace("/k/menu");
    cart.clear();
  }, [cart]);
  useEffect(() => {
    setRemaining(receiptResetSeconds(order.paymentMethod));
  }, [order.id, order.paymentMethod]);
  useEffect(() => {
    if (hideReceiptFromCustomer(current.status)) {
      finish();
      return;
    }
    if (autoResetPaused) return;
    if (remaining <= 0) {
      finish();
      return;
    }
    const timer = window.setTimeout(
      () => setRemaining((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [current.status, autoResetPaused, remaining, finish]);
  if (!cart.ready) return <p role="status">주문 안내를 확인하고 있어요</p>;
  if (
    status &&
    (status.order === null ||
      (status.reason !== "closed" && status.reason !== "not-open"))
  )
    return (
      <Card className="p-7 text-center">
        <h1 className="text-2xl font-bold text-ink-900">
          주문 상태를 확인할 수 없어요
        </h1>
        <p className="mt-3 text-ink-600">
          추가 입금 전에 부스 운영자에게 확인해 주세요.
        </p>
        <Button className="mt-6 w-full" onClick={finish}>
          메뉴로
        </Button>
      </Card>
    );
  if (cart.receiptId !== order.id)
    return (
      <Card className="p-7 text-center">
        <h1 className="text-2xl font-bold text-ink-900">
          종료된 주문 안내예요
        </h1>
        <p className="mt-3 text-ink-600">
          이전 손님의 화면입니다. 주문 문의는 부스에 말씀해 주세요.
        </p>
        <Button className="mt-6 w-full" onClick={finish}>
          메뉴로
        </Button>
      </Card>
    );
  if (hideReceiptFromCustomer(current.status))
    return <p role="status">다음 주문 화면을 준비하고 있어요.</p>;
  return (
    <div className="space-y-5">
      <div className="text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-700 text-white">
          <Check size={27} />
        </div>
        <p className="mt-4 text-sm font-semibold text-brand-700">
          {awaitingPayment ? "주문이 들어갔어요" : "부스에서 결제를 확인했어요"}
        </p>
        <h1 className="tnum mt-1 text-7xl font-black tracking-tight text-ink-900 sm:text-8xl">
          {order.queueNumber}
        </h1>
        <p className="mt-2 text-lg font-semibold text-ink-600">대기번호</p>
      </div>
      {disconnected && (
        <p role="status" className="rounded-lg bg-danger-bg p-3 text-danger">
          최신 결제 상태를 확인하지 못했어요. 이미 송금했다면 다시 보내지 말고
          부스에 확인해 주세요.
        </p>
      )}
      {!awaitingPayment ? (
        <Card className="p-7 text-center">
          <h2 className="text-xl font-bold text-ink-900">
            결제를 확인했어요. 추가로 결제하지 않아도 돼요
          </h2>
          <p className="mt-3 text-ink-600">
            {current.status === "COMPLETED"
              ? "주문이 준비됐어요. 부스에서 받아 주세요."
              : "주문을 준비하고 있어요. 번호가 표시되면 받아 주세요."}
          </p>
        </Card>
      ) : current.paymentMethod === "transfer" ? (
        <Card className="p-5 sm:p-7">
          <div className="rounded-xl bg-brand-50 p-4 text-center">
            <p className="text-sm font-semibold text-brand-700">
              입금자명을 꼭 이렇게 바꿔 주세요
            </p>
            <p className="tnum mt-1 text-4xl font-black text-brand-800">
              {order.queueNumber}
            </p>
          </div>
          {!payment.accountNumber && (
            <p role="alert" className="mt-5 text-center text-danger">
              계좌를 확인할 수 없어요. 송금 전 부스 운영자에게 문의해 주세요.
            </p>
          )}
          {payment.qrImageUrl && (
            <img
              src={payment.qrImageUrl}
              alt="부스 송금 QR"
              className="mx-auto mt-5 size-48 rounded-xl border border-ink-200 bg-white object-contain p-2"
            />
          )}
          <div className="mt-5 text-center">
            <p className="text-sm text-ink-600">직접 송금할 계좌</p>
            <p className="mt-1 text-lg font-bold text-ink-900">
              {payment.bankName} {payment.accountNumber}
            </p>
            <p className="mt-1 text-sm text-ink-600">
              예금주 {payment.accountHolder}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-600">
              옆의 결제 안내문 또는 이 화면을 보고 손님 휴대폰에서 직접 송금해
              주세요.
            </p>
          </div>
          <div className="mt-5 border-t border-ink-100 pt-5 text-center">
            <p className="text-sm font-semibold text-ink-600">
              보낼 금액 · 직접 입력해 주세요
            </p>
            <p className="tnum mt-1 text-4xl font-black text-ink-900">
              {formatWon(order.totalAmount)}
            </p>
          </div>
        </Card>
      ) : (
        <Card className="p-7 text-center">
          <p className="text-lg text-ink-700">부스에</p>
          <p className="tnum mt-2 text-4xl font-black text-ink-900">
            {formatWon(order.totalAmount)}
          </p>
          <p className="mt-2 text-xl font-bold text-ink-900">
            을 직접 내주세요
          </p>
          <p className="mt-4 text-ink-600">준비되면 번호를 불러드릴게요.</p>
        </Card>
      )}
      {payment.notifyEnabled && !current.notifyConsent && awaitingPayment ? (
        <ContactForm orderId={order.id} onEngagedChange={setAutoResetPaused} />
      ) : (
        <p className="text-center text-sm text-ink-600">
          번호가 준비되면 부스 앞 화면에 크게 떠요.
        </p>
      )}
      {awaitingPayment && (
        <p className="text-center text-sm text-ink-600">
          이미 결제하셨다면 다시 내지 마세요. 부스에서 결제를 확인해요.
        </p>
      )}
      <p className="text-center text-sm text-ink-600">
        환불·주문 문의는 부스에 직접 말씀해 주세요.
      </p>
      <div className="sticky bottom-3 rounded-xl bg-ink-25 pt-2">
        <p className="mb-2 text-center text-sm font-semibold text-ink-700">
          {autoResetPaused
            ? "문자 알림 입력 중에는 화면을 유지해요"
            : `${remaining}초 뒤 다음 손님 주문 화면으로 돌아가요`}
        </p>
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {autoResetPaused
            ? "문자 알림 입력 중에는 화면 자동 전환을 멈춥니다."
            : remaining === 5
              ? "5초 뒤 다음 손님 주문 화면으로 돌아갑니다."
              : remaining === 1
                ? "곧 다음 손님 주문 화면으로 돌아갑니다."
                : ""}
        </span>
        <Button type="button" size="lg" className="w-full" onClick={finish}>
          확인 · 다음 손님 <ArrowRight size={19} />
        </Button>
      </div>
    </div>
  );
}

function ContactForm({
  orderId,
  onEngagedChange,
}: {
  orderId: string;
  onEngagedChange: (engaged: boolean) => void;
}) {
  const [state, action, pending] = useActionState(saveContactAction, null);
  const { holdIdle } = useKioskCart();
  const [consent, setConsent] = useState(false);
  const [phone, setPhone] = useState("");
  const engaged = !state?.ok && (consent || phone.length > 0 || pending);
  useEffect(() => {
    holdIdle(engaged);
    onEngagedChange(engaged);
    return () => {
      holdIdle(false);
      onEngagedChange(false);
    };
  }, [engaged, holdIdle, onEngagedChange]);
  const changePhone = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 11);
    setPhone(
      digits.length <= 3
        ? digits
        : digits.length <= 7
          ? `${digits.slice(0, 3)}-${digits.slice(3)}`
          : `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`,
    );
  };
  if (state?.ok)
    return (
      <Card className="border-brand-100 bg-brand-50 p-4 text-center font-semibold text-brand-800">
        준비 완료 알림을 신청했어요.
      </Card>
    );
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold text-ink-900">
        준비되면 문자로 알려드려요
      </h2>
      <p className="mt-1 text-sm text-ink-600">
        못 찾으면 전화드릴 수도 있어요.
      </p>
      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="orderId" value={orderId} />
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-ink-600">
          <Checkbox
            name="consent"
            required
            checked={consent}
            onCheckedChange={(checked) => setConsent(checked === true)}
            className="mt-0.5"
          />
          준비 완료 문자와 주문 관련 연락에 동의해요 · 영업 마감 후 7일 이내
          삭제돼요
        </label>
        <div>
          <Label htmlFor="phone">휴대전화 번호</Label>
          <Input
            id="phone"
            name="phone"
            className="mt-2"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="010-1234-5678"
            value={phone}
            onChange={(event) => changePhone(event.target.value)}
            disabled={!consent || pending}
            required
          />
        </div>
        {state?.ok === false && (
          <p role="alert" className="text-sm font-medium text-danger">
            {state.error}
          </p>
        )}
        <Button
          type="submit"
          variant="outline"
          className="w-full"
          loading={pending}
          loadingText="신청하는 중"
          disabled={!consent}
        >
          문자 알림 신청
        </Button>
      </form>
    </Card>
  );
}
