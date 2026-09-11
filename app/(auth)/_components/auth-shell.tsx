/**
 * 인증 화면 공통 틀 — 가운데 좁은 카드.
 * 목업 정합(A1·A2·A3)은 화면 작업에서 맞춘다. 지금은 동작하는 최소 화면이다.
 */
import Link from "next/link";

export function AuthShell({ code, title, children, footer }: {
  code: string; title: string; children: React.ReactNode; footer?: React.ReactNode;
}) {
  return (
    <main className="flex min-h-dvh items-start justify-center bg-ink-50 px-4 py-12 sm:items-center">
      <div className="w-full max-w-[400px]">
        <Link href="/" className="text-sm font-bold text-brand-700">부스벨</Link>
        <div className="mt-4 rounded-lg border border-ink-200 bg-white p-6">
          <p className="text-xs font-bold tracking-wide text-brand-700">{code}</p>
          <h1 className="mt-1 text-2xl font-bold text-ink-900">{title}</h1>
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-4 text-center text-sm text-ink-500">{footer}</div>}
      </div>
    </main>
  );
}
