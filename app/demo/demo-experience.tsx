"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, Minus, Plus, RotateCcw } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { formatWon } from "@/lib/format";

type Status = "idle" | "PENDING" | "PREPARING" | "COMPLETED";

export function DemoExperience() {
  const [quantity, setQuantity] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const reset = () => {
    setQuantity(0);
    setStatus("idle");
  };
  const guide =
    status === "idle"
      ? quantity
        ? "② 아래 주문하기를 눌러보세요"
        : "① 왼쪽에서 떡볶이를 담아보세요"
      : status === "PENDING"
        ? "③ 오른쪽에서 입금 확인을 눌러보세요"
        : status === "PREPARING"
          ? "④ 오른쪽에서 완료를 눌러보세요"
          : "완료! 호출 화면에 47번이 표시됩니다";
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 p-4">
        <p className="font-bold text-brand-800" aria-live="polite">
          {guide}
        </p>
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-700"
        >
          <RotateCcw size={17} aria-hidden="true" /> 처음부터
        </button>
      </div>
      <div className="grid overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-md lg:grid-cols-2">
        <section className="border-b border-ink-200 p-4 sm:p-6 lg:border-b-0 lg:border-r">
          <p className="text-xs font-bold text-brand-700">손님이 보는 화면</p>
          <h2 className="mt-1 text-2xl font-black text-ink-900">메뉴를 골라 주세요</h2>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <DemoMenu
              name="떡볶이"
              price={5000}
              imageSrc="/illustrations/food/tteokbokki.webp"
              quantity={quantity}
              onAdd={() => setQuantity((value) => value + 1)}
              onMinus={() => setQuantity((value) => Math.max(0, value - 1))}
            />
            <DemoMenu name="순대" price={4000} imageSrc="/illustrations/food/sundae.webp" disabled />
            <DemoMenu name="어묵" price={3000} imageSrc="/illustrations/food/eomuk.webp" disabled />
            <DemoMenu name="콜라" price={2000} imageSrc="/illustrations/food/cola.webp" disabled />
          </div>
          {quantity > 0 && status === "idle" && (
            <Button type="button" size="lg" className="mt-5 w-full" onClick={() => setStatus("PENDING")}>
              {quantity}개 · {formatWon(quantity * 5000)} 주문하기
            </Button>
          )}
          {status !== "idle" && (
            <Card className="mt-5 bg-brand-50 p-5 text-center" aria-live="polite">
              <p className="text-sm font-semibold text-brand-700">대기번호</p>
              <p className="tnum mt-1 text-6xl font-black text-ink-900">47</p>
              <p className="mt-2 text-sm text-ink-600">데모용 주문입니다. 실제 결제·문자는 발생하지 않아요.</p>
            </Card>
          )}
        </section>
        <section className="bg-ink-25 p-4 sm:p-6 lg:min-h-[38rem]" aria-live="polite">
          <p className="text-xs font-bold text-brand-700">내가 보는 운영 화면</p>
          <h2 className="mt-1 text-2xl font-black text-ink-900">주문</h2>
          {status === "idle" ? (
            <div className="mt-5 rounded-xl border border-dashed border-ink-300 p-10 text-center text-ink-500">
              손님이 주문하면 여기에 바로 나타납니다.
            </div>
          ) : (
            <Card className="mt-5 p-4">
              <div className="flex items-start gap-4">
                <span className="tnum text-4xl font-black text-ink-900">47</span>
                <div>
                  <div className="flex gap-2">
                    <Badge tone={status === "PENDING" ? "warn" : status === "PREPARING" ? "cooking" : "done"}>
                      {status === "PENDING" ? "결제 대기" : status === "PREPARING" ? "조리 중" : "완료"}
                    </Badge>
                    <Badge>이체</Badge>
                  </div>
                  <p className="mt-2 font-semibold">떡볶이 {quantity}</p>
                  <p className="tnum mt-1 text-sm text-ink-600">{formatWon(quantity * 5000)}</p>
                </div>
              </div>
              {status === "PENDING" && (
                <Button type="button" className="mt-4 w-full" onClick={() => setStatus("PREPARING")}>
                  입금 확인
                </Button>
              )}
              {status === "PREPARING" && (
                <Button type="button" className="mt-4 w-full" onClick={() => setStatus("COMPLETED")}>
                  완료
                </Button>
              )}
            </Card>
          )}
          {status === "COMPLETED" && (
            <div className="mt-4 rounded-xl bg-ink-900 p-5 text-center text-white">
              <p className="text-sm text-brand-200">호출 화면 미리보기</p>
              <p className="tnum mt-2 text-7xl font-black">47</p>
              <p className="mt-2 text-sm text-ink-300">준비 완료 문자 알림은 별도로 준비 중이에요.</p>
            </div>
          )}
        </section>
      </div>
      <div className="mt-8 text-center">
        <p className="text-sm text-ink-500">이 데모는 브라우저 안에서만 동작하며 데이터를 저장하지 않습니다.</p>
        <Link
          href="/signup"
          className="mt-4 inline-flex h-14 items-center gap-2 rounded-md bg-brand-700 px-6 font-bold text-white"
        >
          <Check size={19} /> 내 부스 만들기
        </Link>
      </div>
    </>
  );
}

function DemoMenu({
  name,
  price,
  imageSrc,
  quantity = 0,
  disabled = false,
  onAdd,
  onMinus,
}: {
  name: string;
  price: number;
  imageSrc: string;
  quantity?: number;
  disabled?: boolean;
  onAdd?: () => void;
  onMinus?: () => void;
}) {
  return (
    <article
      className={`overflow-hidden rounded-xl border bg-white ${quantity ? "border-2 border-brand-700" : "border-ink-100"} ${disabled ? "opacity-55" : ""}`}
    >
      <button
        type="button"
        className="w-full text-left"
        disabled={disabled}
        onClick={onAdd}
        aria-label={disabled ? `${name}${topicParticle(name)} 데모에서 선택할 수 없습니다` : `${name} 담기`}
      >
        <div className="relative aspect-[4/3] overflow-hidden bg-brand-50">
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(max-width: 1024px) 50vw, 260px"
            className="object-cover transition-transform duration-300 hover:scale-[1.03]"
          />
        </div>
        <div className="p-3">
          <strong>{name}</strong>
          {disabled && <span className="ml-2 text-xs font-semibold text-ink-500">예시 메뉴</span>}
          <p className="tnum mt-1 text-sm text-brand-700">{formatWon(price)}</p>
        </div>
      </button>
      {quantity > 0 && (
        <div className="flex items-center justify-center gap-3 border-t border-brand-100 bg-brand-50 p-2">
          <button
            type="button"
            className="touch flex items-center justify-center"
            onClick={onMinus}
            aria-label={`${name} 수량 줄이기`}
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <strong aria-label={`${quantity}개`}>{quantity}</strong>
          <button
            type="button"
            className="touch flex items-center justify-center rounded-full bg-brand-700 text-white"
            onClick={onAdd}
            aria-label={`${name} 수량 늘리기`}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
}

function topicParticle(value: string) {
  const lastCode = value.charCodeAt(value.length - 1);
  const hasFinalConsonant = lastCode >= 0xac00 && lastCode <= 0xd7a3 && (lastCode - 0xac00) % 28 !== 0;
  return hasFinalConsonant ? "은" : "는";
}
