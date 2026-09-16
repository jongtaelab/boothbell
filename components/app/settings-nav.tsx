"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/app/settings", label: "기본 설정", exact: true },
  { href: "/app/settings/payment-guide", label: "결제 안내" },
  { href: "/app/devices", label: "기기" },
  { href: "/app/team", label: "팀원" },
  { href: "/app/account", label: "내 계정" },
] as const;

const SETTINGS_ROUTES = ["/app/settings", "/app/devices", "/app/team", "/app/account"];

export function SettingsNav() {
  const pathname = usePathname();
  if (!SETTINGS_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) return null;

  return (
    <div className="border-b border-ink-200 bg-white">
      <nav aria-label="설정 메뉴" className="mx-auto flex max-w-[1120px] overflow-x-auto px-4 sm:px-6 lg:px-8">
        {ITEMS.map((item) => {
          const active = "exact" in item && item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={(event) => {
                if (document.body.dataset.settingsDirty !== "true") return;
                if (!window.confirm("저장하지 않은 변경사항이 있습니다. 변경사항을 버리고 이동할까요?")) event.preventDefault();
                else delete document.body.dataset.settingsDirty;
              }}
              className={cn(
                "flex h-12 shrink-0 items-center border-b-2 px-4 text-sm font-semibold transition-colors first:pl-0",
                active ? "border-brand-700 text-brand-800" : "border-transparent text-ink-500 hover:text-ink-800",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
