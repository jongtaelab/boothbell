"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { adminLogoutAction } from "./login/actions";

const ITEMS = [
  { href: "/admin", label: "운영 개요", exact: true },
  { href: "/admin/events", label: "운영 이벤트" },
  { href: "/admin/audit", label: "변경 기록" },
  { href: "/admin/schools", label: "학교" },
  { href: "/admin/security", label: "보안 설정" },
] as const;

export function AdminNavClient({ environment }: { environment: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const active = (item: (typeof ITEMS)[number]) =>
    "exact" in item && item.exact ? pathname === item.href : pathname.startsWith(item.href);
  return (
    <header className="sticky top-0 z-30 border-b border-ink-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex min-h-16 w-full max-w-[1180px] items-center gap-3 px-4 sm:px-6">
        <Link href="/admin" className="shrink-0 font-black text-brand-800" onClick={() => setOpen(false)}>
          부스벨 운영
        </Link>
        <span className="rounded-full border border-ink-200 bg-ink-50 px-2 py-1 text-[11px] font-semibold text-ink-600">
          {environment}
        </span>
        <nav aria-label="관리자 주요 메뉴" className="ml-auto hidden items-center gap-1 text-sm font-semibold lg:flex">
          {ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active(item) ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-2.5 text-ink-600 hover:bg-ink-50 hover:text-ink-900",
                active(item) && "bg-brand-50 text-brand-800",
              )}
            >
              {item.label}
            </Link>
          ))}
          <form action={adminLogoutAction}>
            <button className="min-h-10 rounded-lg px-3 text-ink-500 hover:bg-ink-50">로그아웃</button>
          </form>
        </nav>
        <button
          type="button"
          className="ml-auto flex size-12 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-50 lg:hidden"
          aria-label={open ? "관리자 메뉴 닫기" : "관리자 메뉴 열기"}
          aria-expanded={open}
          aria-controls="admin-mobile-nav"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
      </div>
      {open && (
        <nav
          id="admin-mobile-nav"
          aria-label="관리자 모바일 메뉴"
          className="mx-auto grid w-full max-w-[1180px] gap-1 border-t border-ink-100 px-4 py-3 sm:px-6 lg:hidden"
        >
          {ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active(item) ? "page" : undefined}
              onClick={() => setOpen(false)}
              className={cn(
                "flex min-h-12 items-center rounded-lg px-3 font-semibold text-ink-700",
                active(item) ? "bg-brand-50 text-brand-800" : "hover:bg-ink-50",
              )}
            >
              {item.label}
            </Link>
          ))}
          <form action={adminLogoutAction}>
            <button className="flex min-h-12 w-full items-center rounded-lg px-3 text-left font-semibold text-ink-500 hover:bg-ink-50">
              로그아웃
            </button>
          </form>
        </nav>
      )}
    </header>
  );
}
