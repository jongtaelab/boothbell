import Link from "next/link";
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 p-5 text-center">
      <h1 className="text-2xl font-bold text-ink-900">화면을 찾을 수 없어요</h1>
      <p className="text-ink-600">메뉴 화면으로 돌아가 다시 시작해 주세요.</p>
      <Link
        href="/k"
        className="flex min-h-14 items-center rounded-lg bg-brand-700 px-6 font-bold text-white"
      >
        메뉴로 돌아가기
      </Link>
    </main>
  );
}
