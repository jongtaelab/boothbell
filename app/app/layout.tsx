/**
 * 부스 어드민(/app) 공통 틀.
 *
 * ★ 여기서 requireAccount() 를 부르지만 **이것만으로는 권한이 아니다.**
 *   레이아웃은 화면 이동 때 다시 돌지 않을 수 있고, Server Action 은 레이아웃을 거치지 않는다.
 *   **데이터를 읽거나 바꾸는 곳마다** requireAccount() / requireOwner() 를 부른다 (04 §4.5).
 */
import { boothContext, requireAccount } from "@/lib/auth";
import { withBooth } from "@/lib/db/tx";
import { booth, businessDay, orders } from "@/lib/db/repo";
import { showsCookingTab, type OrderSteps } from "@/lib/order-status";
import { AppNav, ConnectionBanner, SettingsNav } from "@/components/app";
import { ProductFrame } from "@/components/product-frame";
import Link from "next/link";
import { logOutAction } from "../(auth)/actions";

const STATUS: Record<string, string> = {
  setup: "세팅 중",
  active: "운영 중",
  closed: "종료",
  suspended: "이용 정지 · 읽기 전용",
};

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // requireAccount() 가 이메일 미인증(예전 가입 방식)을 /login 으로 보낸다. 여기서 한 번 더 확인하지 않는다.
  const s = await requireAccount();
  const data = await withBooth(boothContext(s), async (tx) => ({
    info: await booth.current(tx),
    openDay: await businessDay.getOpenBusinessDay(tx),
    activeCookingCount: await orders.countActiveCooking(tx),
  }));
  const info = data.info;
  return (
    <ProductFrame>
      <div className="print:hidden">
        <ConnectionBanner />
        <header className="border-b border-ink-200 bg-white">
          <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-bold text-ink-900">
              {info?.name ?? "부스"}
            </p>
            <p className="text-xs text-ink-500">
              {s.boothStatus === "active" ? (data.openDay ? "영업 중" : "영업 준비") : (STATUS[s.boothStatus] ?? s.boothStatus)} ·{" "}
              {s.role === "owner" ? "대표" : "팀원"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/app/account"
              className="flex h-10 items-center rounded-md border border-ink-200 px-3 text-sm font-semibold text-ink-700 hover:border-ink-300"
            >
              내 계정
            </Link>
            <form action={logOutAction}>
              <button
                type="submit"
                className="h-10 rounded-md border border-ink-200 px-3 text-sm font-semibold text-ink-700 hover:border-ink-300"
              >
                로그아웃
              </button>
            </form>
          </div>
          </div>
        </header>
        {s.boothStatus === "suspended" && (
          <p className="border-b border-danger-line bg-danger-bg px-4 py-2 text-sm text-danger">
            이 부스는 이용이 정지되었습니다. 기록 조회만 할 수 있습니다.
          </p>
        )}
        {s.entitlement === "none" && (
          <p className="border-b border-brand-200 bg-brand-50 px-4 py-2 text-sm text-brand-800">
            운영을 시작하려면 플랜을 선택해야 합니다.{" "}
            {s.role === "owner" ? (
              <Link href="/plans" className="font-bold underline">
                플랜 보기
              </Link>
            ) : (
              "주인 계정에 플랜 선택을 요청해 주세요."
            )}
          </p>
        )}
        {s.entitlement === "scheduled" && (
          <p className="border-b border-ink-200 bg-white px-4 py-2 text-sm text-ink-700">
            이용권 시작 전입니다. 메뉴와 설정은 준비할 수 있고, 영업과 주문은 시작일부터 열립니다. {s.role === "owner" && <Link href="/app/account/billing" className="font-bold text-brand-700 underline">기간 확인</Link>}
          </p>
        )}
        {s.entitlement === "expired" && (
          <p className="border-b border-danger-line bg-danger-bg px-4 py-2 text-sm text-danger">
            이용 기간이 끝나 읽기 전용입니다. 새 플랜을 선택하면 운영을 다시
            시작할 수 있습니다. {s.role === "owner" && <Link href="/plans" className="font-bold underline">이용권 보기</Link>}
          </p>
        )}
        {s.entitlement === "grace" && (
          <p className="border-b border-warn-line bg-warn-bg px-4 py-2 text-sm text-warn">
            결제 갱신을 확인해 주세요. 유예 기간에는 운영이 계속됩니다.
          </p>
        )}
        <AppNav
          role={s.role}
          showCooking={showsCookingTab(
            (info?.orderSteps ?? 3) as OrderSteps,
            data.activeCookingCount,
          )}
        />
        {s.role === "owner" && <SettingsNav />}
      </div>
      {children}
    </ProductFrame>
  );
}
