"use client";
import Link from "next/link";
import { Button, Card } from "@/components/ui";

/**
 * 부스 운영 화면(/app/*) 페이지 오류. 축제 현장 태블릿에서 기본 오류 화면이 뜨지 않게 한다.
 * layout(인증·부스 조회) 오류는 app/error.tsx 가 받는다.
 */
export default function OperatorError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="flex min-h-[60dvh] items-center justify-center p-5">
      <Card className="w-full max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-ink-900">주문 정보를 불러오지 못했어요</h1>
        <p className="mt-3 text-ink-600">
          네트워크가 잠시 끊겼을 수 있어요. 방금 누른 처리가 반영됐는지 새로고침한 목록에서 먼저 확인해 주세요.
        </p>
        <Button className="mt-6 w-full" onClick={retry}>
          다시 불러오기
        </Button>
        <Link href="/app" className="mt-3 flex min-h-12 items-center justify-center font-semibold text-brand-700">
          주문 목록으로
        </Link>
      </Card>
    </main>
  );
}
