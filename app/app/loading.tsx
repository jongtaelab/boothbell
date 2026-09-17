/**
 * 부스 운영 화면(/app/*) 로딩 경계 — 레이아웃(헤더·탭)은 그대로 두고 본문 자리에 주문 카드 스켈레톤 3장.
 * design/06-states.md §3.1 (B1 은 3장) · 07_구조_개선_통합.md S3-1
 *
 * ★ 이 경계가 생기면 페이지 응답이 스트리밍된다. owner 전용 화면의 `requireOwner()` redirect 는
 *   307 이 아니라 **200 + 클라이언트 이동**(meta refresh)으로 바뀐다.
 *   redirect 는 페이지 본문을 만들기 전에 던지므로 staff 응답에는 owner 화면 내용이 없다 —
 *   화면 6곳의 응답 본문을 브라우저 E2E 가 매번 확인한다 (tests/e2e/loading-boundary.spec.ts).
 */
export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8" role="status" aria-live="polite">
      <p className="sr-only">화면을 불러오고 있어요</p>
      <div className="mb-6 h-8 w-32 animate-pulse rounded-sm bg-ink-100 motion-reduce:animate-none" aria-hidden />
      <div className="max-w-[820px] space-y-4" aria-hidden>
        <div className="h-28 animate-pulse rounded-xl border border-ink-200 bg-white motion-reduce:animate-none" />
        <div className="h-52 animate-pulse rounded-xl border border-ink-200 bg-white motion-reduce:animate-none" />
        <div className="h-36 animate-pulse rounded-xl border border-ink-200 bg-white motion-reduce:animate-none" />
      </div>
    </main>
  );
}
