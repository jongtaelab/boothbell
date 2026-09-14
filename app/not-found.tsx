import Link from "next/link";

/** 없는 주소 — 앱 전체의 기본 404. 키오스크(/k)는 app/k/not-found.tsx 가 따로 받는다. */
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ink-50 p-5 text-center">
      <p className="text-sm font-semibold text-brand-700">404</p>
      <h1 className="text-2xl font-bold text-ink-900">화면을 찾을 수 없어요</h1>
      <p className="max-w-md text-ink-600">주소가 바뀌었거나 권한이 없는 화면일 수 있어요.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Link href="/" className="flex min-h-12 items-center rounded-lg bg-brand-700 px-6 font-bold text-white">
          처음으로
        </Link>
        <Link href="/app" className="flex min-h-12 items-center rounded-lg border border-ink-200 bg-white px-6 font-semibold text-ink-800">
          운영 화면으로
        </Link>
      </div>
    </main>
  );
}
