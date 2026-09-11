import Link from "next/link";
import { BellRing } from "lucide-react";

export function MarketingHeader() {
  return <header className="border-b border-ink-100 bg-white/95"><div className="mx-auto flex min-h-16 max-w-[1200px] items-center gap-5 px-4 sm:px-6"><Link href="/" className="flex items-center gap-2 text-lg font-black text-brand-800"><BellRing size={23} /> 부스벨</Link><nav className="ml-auto flex items-center gap-1 text-sm font-semibold text-ink-600"><Link href="/demo" className="rounded-md px-3 py-2 hover:bg-ink-50">체험</Link><Link href="/pricing" className="rounded-md px-3 py-2 hover:bg-ink-50">요금</Link><Link href="/login" className="rounded-md px-3 py-2 hover:bg-ink-50">로그인</Link><Link href="/signup" className="ml-1 hidden rounded-md bg-brand-700 px-4 py-2.5 text-white sm:inline-flex">시작하기</Link></nav></div></header>;
}
