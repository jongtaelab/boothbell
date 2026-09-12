export default function Loading() {
  return (
    <main
      className="mx-auto max-w-[680px] px-5 py-10"
      role="status"
      aria-live="polite"
    >
      <p className="font-semibold text-ink-600">주문 화면을 준비하고 있어요</p>
      <div className="mt-5 h-40 animate-pulse rounded-xl bg-ink-100 motion-reduce:animate-none" />
    </main>
  );
}
