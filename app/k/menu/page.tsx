/**
 * K1. 메뉴 선택
 * 권한: kiosk:order
 * 명세: docs/07-screens.md 「K1」 · 목업: 부스벨-전체화면.html#s-K1Menu
 *
 * TODO 구현
 */
export default function Page() {
  return (
    <main className="mx-auto max-w-[560px] p-6">
      <p className="text-xs font-bold tracking-wide text-brand-700">K1</p>
      <h1 className="mt-2 text-2xl font-bold text-ink-900">메뉴 선택</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-500">
        아직 만들지 않았습니다. 명세는 <code className="rounded bg-ink-50 px-1.5 py-0.5 text-[13px]">docs/07-screens.md</code> 의
        「K1」 항목, 화면은 목업의 <code className="rounded bg-ink-50 px-1.5 py-0.5 text-[13px]">K1Menu</code> 를 보세요.
      </p>
      <p className="mt-2 text-[13px] text-ink-400">권한 · kiosk:order</p>
    </main>
  );
}
