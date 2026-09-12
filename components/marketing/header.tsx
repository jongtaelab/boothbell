import Link from 'next/link';

export function MarketingHeader() {
  return (
    <header className="border-b border-ink-100 bg-ink-25/95">
      <div className="mx-auto flex min-h-[72px] max-w-[1200px] items-center gap-8 px-5 sm:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-xl font-bold text-brand-800">
          <img src="/brand/boothbell.png" alt="" width={28} height={28} />부스벨
        </Link>
        <nav aria-label="주요 메뉴" className="hidden items-center gap-7 text-sm font-medium text-ink-600 xl:flex">
          <Link href="/#features">기능</Link><Link href="/#pricing">요금제</Link><Link href="/#reviews">후기</Link><Link href="/#faq">자주 묻는 질문</Link>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-4 text-sm font-semibold">
          <Link href="/login" className="py-3 text-ink-600">로그인</Link>
          <Link href="/signup" className="rounded-md bg-brand-700 px-4 py-2.5 text-white hover:bg-brand-600">시작하기</Link>
        </div>
      </div>
    </header>
  );
}
