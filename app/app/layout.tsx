/**
 * 부스 어드민(/app) 공통 틀.
 *
 * ★ 여기서 requireAccount() 를 부르지만 **이것만으로는 권한이 아니다.**
 *   레이아웃은 화면 이동 때 다시 돌지 않을 수 있고, Server Action 은 레이아웃을 거치지 않는다.
 *   **데이터를 읽거나 바꾸는 곳마다** requireAccount() / requireOwner() 를 부른다 (04 §4.5).
 */
import { boothContext, requireAccount } from "@/lib/auth";
import { withBooth } from "@/lib/db/tx";
import { booth, orders } from "@/lib/db/repo";
import { showsCookingTab, type OrderSteps } from "@/lib/order-status";
import { AppNav, ConnectionBanner } from "@/components/app";
import Link from "next/link";
import { logOutAction } from "../(auth)/actions";

const STATUS: Record<string, string> = {
  setup: "세팅 중", active: "운영 중", closed: "종료", suspended: "이용 정지 · 읽기 전용",
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireAccount();
  const data = await withBooth(boothContext(s), async (tx) => ({
    info: await booth.current(tx),
    activeCookingCount: await orders.countActiveCooking(tx),
  }));
  const info = data.info;
  return (
    <div className="min-h-dvh bg-ink-50">
      <ConnectionBanner />
      <header className="flex items-center justify-between gap-3 border-b border-ink-200 bg-white px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold text-ink-900">{info?.name ?? "부스"}</p>
          <p className="text-xs text-ink-500">
            {STATUS[s.boothStatus] ?? s.boothStatus} · {s.role === "owner" ? "대표" : "팀원"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/app/account" className="flex h-10 items-center rounded-md border border-ink-200 px-3 text-sm font-semibold text-ink-700 hover:border-ink-300">내 계정</Link>
          <form action={logOutAction}>
            <button type="submit" className="h-10 rounded-md border border-ink-200 px-3 text-sm font-semibold text-ink-700 hover:border-ink-300">
              로그아웃
            </button>
          </form>
        </div>
      </header>
      {s.boothStatus === "suspended" && (
        <p className="border-b border-danger-line bg-danger-bg px-4 py-2 text-sm text-danger">
          이 부스는 이용이 정지되었습니다. 기록 조회만 할 수 있습니다.
        </p>
      )}
      <AppNav role={s.role} showCooking={showsCookingTab((info?.orderSteps ?? 3) as OrderSteps, data.activeCookingCount)} />
      {children}
    </div>
  );
}
