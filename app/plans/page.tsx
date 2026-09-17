import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Banner } from "@/components/ui";
import { PlanSelector } from "@/components/billing";
import { ProductFrame } from "@/components/product-frame";
import { getSession, boothContext } from "@/lib/auth";
import { withBooth } from "@/lib/db/tx";
import { booth } from "@/lib/db/repo";
import { todayInSeoul } from "@/lib/billing/period";
import { payablePlanKeys } from "@/lib/billing/catalog.server";
import { logOutAction } from "../(auth)/actions";

export const metadata: Metadata = {
  title: "축제 이용권 선택",
  description: "축제 운영 기간에 맞는 부스벨 이용권을 선택합니다.",
};

export default async function PlansPage({
  searchParams,
}: {
  searchParams: Promise<{ signup?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login?next=/plans");

  const [query, info] = await Promise.all([
    searchParams,
    withBooth(boothContext(session), (tx) => booth.current(tx)),
  ]);

  return (
    <ProductFrame className="bg-ink-25">
      <main className="min-h-dvh">
        <header className="border-b border-ink-200 bg-white">
          <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-4 py-4 sm:px-6">
            <div className="min-w-0">
              <Link href="/" className="text-sm font-bold text-brand-700">부스벨</Link>
              <p className="mt-1 truncate text-sm text-ink-600">{info?.name ?? "내 부스"}</p>
            </div>
            <div className="flex items-center gap-2">
              {session.emailVerified && (
                <Link href="/app" className="inline-flex h-12 items-center rounded-md border border-ink-200 px-4 text-sm font-semibold text-ink-700 hover:border-ink-300">
                  부스 관리
                </Link>
              )}
              <form action={logOutAction}>
                <button type="submit" className="h-12 rounded-md px-3 text-sm font-semibold text-ink-500 hover:text-ink-800">
                  로그아웃
                </button>
              </form>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1120px] px-4 py-8 sm:px-6 sm:py-12">
          {query.signup === "1" && (
            <Banner tone="info" className="mb-6">이메일 인증을 마치고 부스를 만들었습니다. 결제 전에 축제 기간을 먼저 확인해 주세요.</Banner>
          )}
          <div className="max-w-[720px]">
            <p className="text-sm font-bold text-brand-700">축제 이용권</p>
            <h1 className="mt-2 text-3xl font-bold leading-tight text-ink-900 sm:text-4xl">축제 기간에 맞는 이용권을 선택하세요</h1>
            <p className="mt-4 text-base leading-relaxed text-ink-600">
              모든 플랜에서 기능은 같습니다. 운영할 날짜와 기간만 정하면 됩니다.
            </p>
          </div>

          <div className="mt-8">
            <PlanSelector
              minDate={todayInSeoul()}
              role={session.role}
              emailVerified={session.emailVerified}
              entitlement={session.entitlement}
              payablePlans={payablePlanKeys()}
            />
          </div>

          <section aria-labelledby="plan-faq-title" className="mt-10 border-t border-ink-200 pt-8">
            <h2 id="plan-faq-title" className="text-xl font-bold text-ink-900">결제 전에 확인해 주세요</h2>
            <div className="mt-4 grid max-w-[820px] gap-3">
              <details className="rounded-lg border border-ink-200 bg-white p-4">
                <summary className="cursor-pointer font-semibold text-ink-900">결제하면 바로 기간이 시작되나요?</summary>
                <p className="mt-3 text-sm leading-relaxed text-ink-600">아니요. 선택한 축제 시작일부터 계산합니다. 시작 전에도 메뉴와 부스 설정을 준비할 수 있습니다.</p>
              </details>
              <details className="rounded-lg border border-ink-200 bg-white p-4">
                <summary className="cursor-pointer font-semibold text-ink-900">문자 알림이 포함되나요?</summary>
                <p className="mt-3 text-sm leading-relaxed text-ink-600">현재 이용권에는 문자 사용권과 충전 상품을 넣지 않습니다. 문자 정책이 준비되면 별도로 안내합니다.</p>
              </details>
              <details className="rounded-lg border border-ink-200 bg-white p-4">
                <summary className="cursor-pointer font-semibold text-ink-900">자동으로 다시 결제되나요?</summary>
                <p className="mt-3 text-sm leading-relaxed text-ink-600">아니요. 축제 기간형 이용권은 한 번만 결제하며 자동 갱신되지 않습니다.</p>
              </details>
              <details className="rounded-lg border border-ink-200 bg-white p-4">
                <summary className="cursor-pointer font-semibold text-ink-900">환불은 어디에서 확인하나요?</summary>
                <p className="mt-3 text-sm leading-relaxed text-ink-600">내 이용권에서 결제 상태를 확인할 수 있습니다. 도움이 필요하면 support@solisle.com으로 문의해 주세요.</p>
              </details>
            </div>
          </section>
        </div>
      </main>
    </ProductFrame>
  );
}
