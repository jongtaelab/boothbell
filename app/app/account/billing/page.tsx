import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { PageHeader, PageShell } from "@/components/app";
import { Banner, Card } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { festivalPlanByKey, formatWon } from "@/lib/billing/plans";
import { todayInSeoul } from "@/lib/billing/period";
import { billingOverview } from "@/lib/domain/billing";
import { StartDateForm } from "./start-date-form";
import { AccountSectionNav } from "../account-section-nav";
import { deviceLimitsFor } from "@/lib/subscription";

export const metadata: Metadata = { title: "내 이용권" };

const STATUS: Record<string, string> = {
  active: "사용 중",
  grace: "결제 확인 필요",
  expired: "이용 종료",
  cancelled: "종료 예정",
};

/** 모르는 상태 값이 와도 화면이 깨지지 않게 한다. */
const statusLabel = (status: string) => STATUS[status] ?? "상태 확인 중";

const DATE = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** 알 수 없는 key(옛 플랜 포함)는 원문 그대로 보인다. */
function planName(plan: string) {
  return festivalPlanByKey(plan)?.name ?? plan;
}

export default async function AccountBillingPage() {
  const session = await requireOwner();
  const overview = await billingOverview(session);
  const current = overview.subscription;
  const scheduled = session.entitlement === "scheduled";
  const waiting = overview.view === "pending" || overview.view === "delayed";
  const devicePolicy = deviceLimitsFor({ entitlement: session.entitlement, plan: current?.plan ?? null });

  return (
    <PageShell>
      <PageHeader title="내 이용권" description="부스벨 이용 기간과 결제 안내를 확인합니다." />
      <AccountSectionNav current="billing" />
      {!current ? (
        <Card className="p-6 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700"><CreditCard size={23} aria-hidden /></div>
          <h2 className="mt-4 text-lg font-bold text-ink-900">아직 구매한 이용권이 없습니다</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">축제 기간을 선택한 뒤 이용권을 준비할 수 있습니다.</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">구매 전에도 주문 태블릿 {devicePolicy.limits.order}대와 주문 현황판 {devicePolicy.limits.display}대까지 미리 연결할 수 있어요.</p>
          <Link href="/plans" className="mt-5 inline-flex h-12 items-center justify-center rounded-md bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-600">이용권 살펴보기</Link>
        </Card>
      ) : (
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-brand-700">{scheduled ? "시작 예정" : statusLabel(current.status)}</p>
              <h2 className="mt-1 text-xl font-bold text-ink-900">{planName(current.plan)}</h2>
            </div>
            <span className="rounded-full bg-ink-50 px-3 py-1 text-xs font-semibold text-ink-600">1회 이용권</span>
          </div>
          <dl className="mt-6 divide-y divide-ink-200 border-y border-ink-200 text-sm">
            <div className="flex justify-between gap-4 py-4"><dt className="text-ink-500">시작</dt><dd className="text-right font-semibold text-ink-900">{DATE.format(current.periodStart)}</dd></div>
            <div className="flex justify-between gap-4 py-4"><dt className="text-ink-500">종료</dt><dd className="text-right font-semibold text-ink-900">{DATE.format(current.periodEnd)}</dd></div>
            <div className="flex justify-between gap-4 py-4"><dt className="text-ink-500">결제 서비스</dt><dd className="font-semibold text-ink-900">{current.provider === "groble" ? "그로블" : current.provider}</dd></div>
            <div className="flex justify-between gap-4 py-4"><dt className="text-ink-500">포함 기기</dt><dd className="text-right font-semibold text-ink-900">주문 태블릿 {devicePolicy.limits.order}대 · 현황판 {devicePolicy.limits.display}대</dd></div>
          </dl>
          {devicePolicy.warning && <p className="mt-4 text-sm font-medium text-warn">{devicePolicy.warning}</p>}
          {scheduled && (
            <StartDateForm
              currentDate={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(current.periodStart)}
              today={todayInSeoul()}
              days={festivalPlanByKey(current.plan)?.days ?? Math.max(1, Math.round((current.periodEnd.getTime() - current.periodStart.getTime() - 21_600_000) / 86_400_000))}
            />
          )}
        </Card>
      )}

      {waiting && (
        <Banner tone="warn" className="mt-5">
          결제 확인이 진행 중입니다. <strong>다시 결제하지 마세요.</strong>
          {overview.requestCode && <> 문의 번호 <span className="font-mono font-semibold">{overview.requestCode}</span></>}
        </Banner>
      )}
      {overview.view === "conflict" && (
        <Banner tone="warn" className="mt-5">
          결제 금액이나 상품이 예상과 달라 이용권을 자동으로 열지 않았습니다. 확인 중이니 다시 결제하지 마세요.
          {overview.requestCode && <> 문의 번호 <span className="font-mono font-semibold">{overview.requestCode}</span></>}
        </Banner>
      )}
      {overview.view === "refund_pending" && (
        <Banner tone="info" className="mt-5">
          환불 요청을 확인하고 있습니다. 환불이 끝나기 전까지는 이용권을 그대로 쓸 수 있습니다.
        </Banner>
      )}

      {overview.transactions.length > 0 && (
        <Card className="mt-5 p-5 sm:p-6">
          <h2 className="text-lg font-bold text-ink-900">결제 내역</h2>
          <p className="mt-1 text-sm text-ink-600">부스벨이 남기는 것은 금액과 시각뿐입니다. 카드 정보는 저장하지 않습니다.</p>
          <ul className="mt-4 divide-y divide-ink-200 border-y border-ink-200 text-sm">
            {overview.transactions.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-4 py-4">
                <div>
                  <p className="font-semibold text-ink-900">{row.kind === "refund" ? "환불" : "결제"}</p>
                  <p className="mt-1 text-ink-500">{DATE.format(new Date(row.occurredAt))}</p>
                  {row.kind === "payment" && (row.couponDiscountAmount ?? 0) > 0 && (
                    <p className="mt-1 text-xs text-ink-500">
                      정가 {formatWon(row.originalAmount ?? row.amount)} · 쿠폰 할인 -{formatWon(row.couponDiscountAmount ?? 0)}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  {row.kind === "payment" && (row.couponDiscountAmount ?? 0) > 0 && (
                    <p className="text-xs text-ink-500">실제 결제액</p>
                  )}
                  <span className={`font-semibold ${row.kind === "refund" ? "text-danger" : "text-ink-900"}`}>
                    {row.kind === "refund" ? "-" : ""}{formatWon(row.amount)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-5 rounded-lg border border-ink-200 bg-white p-4 text-sm leading-relaxed text-ink-600">
        결제·환불 문의는 <a className="font-semibold text-brand-700 underline" href="mailto:support@solisle.com">support@solisle.com</a>으로 보내 주세요. 손님 주문대금과 부스벨 이용료는 서로 별개입니다.
      </div>

    </PageShell>
  );
}
