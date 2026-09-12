"use client";
import Link from "next/link";
import { Button, Card } from "@/components/ui";
export default function KioskError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-50 p-5">
      <Card className="w-full max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-ink-900">
          잠시 연결이 원활하지 않아요
        </h1>
        <p className="mt-3 text-ink-600">
          주문 중이었다면 같은 주문의 접수 여부부터 다시 확인해 주세요. 반복해서
          새 주문을 만들 필요는 없어요.
        </p>
        <Button className="mt-6 w-full" onClick={retry}>
          다시 시도
        </Button>
        <Link
          href="/k/cart"
          className="mt-3 flex min-h-12 items-center justify-center font-semibold text-brand-700"
        >
          주문 확인으로
        </Link>
      </Card>
    </main>
  );
}
