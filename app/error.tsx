"use client";
import Link from "next/link";
import { Button, Card } from "@/components/ui";

/**
 * 공개·인증 화면과 하위 layout(예: app/app/layout.tsx) 에서 난 오류.
 * ★ 같은 폴더의 error.tsx 는 그 폴더 layout 의 오류를 잡지 못한다. 그래서 루트에도 둔다.
 *   루트 layout 자체의 오류는 app/global-error.tsx 가 받는다.
 */
export default function AppError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-50 p-5">
      <Card className="w-full max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-ink-900">잠시 문제가 생겼어요</h1>
        <p className="mt-3 text-ink-600">네트워크가 불안정하거나 서버가 잠시 응답하지 않았어요. 다시 시도해 주세요.</p>
        <Button className="mt-6 w-full" onClick={retry}>
          다시 시도
        </Button>
        <Link href="/" className="mt-3 flex min-h-12 items-center justify-center font-semibold text-brand-700">
          처음으로
        </Link>
      </Card>
    </main>
  );
}
