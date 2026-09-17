import Link from "next/link";
import { cn } from "@/lib/cn";

const ITEMS = [
  { key: "account", href: "/app/account", label: "계정 정보" },
  { key: "billing", href: "/app/account/billing", label: "내 이용권" },
] as const;

export function AccountSectionNav({
  current,
  showBilling = true,
}: {
  current: (typeof ITEMS)[number]["key"];
  showBilling?: boolean;
}) {
  return (
    <nav aria-label="내 계정 메뉴" className="mb-5 flex border-b border-ink-200">
      {ITEMS.filter((item) => showBilling || item.key !== "billing").map((item) => {
        const active = item.key === current;
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-11 items-center border-b-2 px-4 text-sm font-semibold transition-colors first:pl-0",
              active ? "border-brand-700 text-brand-800" : "border-transparent text-ink-500 hover:text-ink-800",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
