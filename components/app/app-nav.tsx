"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, ChefHat, ClipboardList, Menu, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  cooking?: boolean;
  owner?: boolean;
};

const NAV: readonly NavItem[] = [
  { href: "/app", label: "주문", icon: ClipboardList },
  { href: "/app/cooking", label: "조리", icon: ChefHat, cooking: true },
  { href: "/app/menu", label: "메뉴", icon: Menu },
  { href: "/app/report", label: "리포트", icon: BarChart3, owner: true },
];

export function AppNav({ role, showCooking }: {
  role: "owner" | "staff";
  showCooking: boolean;
}) {
  const pathname = usePathname();
  const links = NAV.filter((item) => (!item.owner || role === "owner") && (!item.cooking || showCooking));

  return (
    <div className="border-b border-ink-200 bg-white">
      <nav aria-label="부스 운영" className="mx-auto flex max-w-[1120px] items-stretch gap-1 overflow-x-auto px-3 sm:px-5 lg:px-7">
        {links.map(({ href, label, icon: Icon }) => {
          const active = href === "/app" ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-12 min-w-[72px] flex-1 items-center justify-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors sm:flex-none",
                active
                  ? "border-brand-700 text-brand-700"
                  : "border-transparent text-ink-500 hover:text-ink-800",
              )}
            >
              <Icon size={18} aria-hidden />
              {label}
            </Link>
          );
        })}
        {role === "owner" && (
          <Link
            href="/app/settings"
            aria-label="부스 설정"
            aria-current={["/app/settings", "/app/devices", "/app/team", "/app/account"].some((route) => pathname === route || pathname.startsWith(`${route}/`)) ? "page" : undefined}
            className={cn(
              "flex min-h-12 min-w-12 items-center justify-center border-b-2 px-3 transition-colors",
              ["/app/settings", "/app/devices", "/app/team", "/app/account"].some((route) => pathname === route || pathname.startsWith(`${route}/`))
                ? "border-brand-700 text-brand-700"
                : "border-transparent text-ink-500 hover:text-ink-800",
            )}
          >
            <Settings size={20} aria-hidden />
          </Link>
        )}
      </nav>
    </div>
  );
}
