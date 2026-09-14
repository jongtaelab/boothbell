"use client";
import "./globals.css";

/**
 * 루트 layout 까지 실패했을 때의 마지막 화면.
 * ★ 루트 layout 을 대신하므로 <html>·<body> 를 직접 그린다. metadata 를 내보낼 수 없어 <title> 을 쓴다.
 *   layout 이 실패한 상황이라 공통 부품(@/components/ui)·Toaster 에 기대지 않는다.
 */
export default function GlobalError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="ko">
      <body>
        <title>문제가 생겼어요 · 부스벨</title>
        <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ink-50 p-5 text-center">
          <h1 className="text-2xl font-bold text-ink-900">잠시 문제가 생겼어요</h1>
          <p className="max-w-md text-ink-600">화면을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>
          <button
            type="button"
            onClick={retry}
            className="min-h-12 rounded-lg bg-brand-700 px-6 font-bold text-white"
          >
            다시 시도
          </button>
        </main>
      </body>
    </html>
  );
}
