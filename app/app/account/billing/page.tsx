import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { PageHeader, PageShell } from "@/components/app";
import { Banner, Card } from "@/components/ui";
import { boothContext, requireOwner } from "@/lib/auth";
import { withBooth } from "@/lib/db/tx";
import { latestSubscription } from "@/lib/subscription";

export const metadata: Metadata = { title: "내 이용권" };

const STATUS = {
  active: "사용 중",
  grace: "결제 확인 필요",
  expired: "이용 종료",
  cancelled: "종료 예정",
} as const;

const DATE = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function planName(plan: string) {
  const names: Record<string, string> = {
    day: "축제 1일권",
    festival: "축제 이용권",
    "festival-1-day": "축제 1일권",
    "festival-2-day": "축제 2일권",
    "festival-3-day": "축제 3일권",
  };
  return names[plan] ?? plan;
}

export default async function AccountBillingPage() {
  const session = await requireOwner();
  const current = await withBooth(boothContext(session), (tx) => latestSubscription(tx));

  return (
    <PageShell>
      <PageHeader title="내 이용권" description="부스벨 이용 기간과 결제 안내를 확인합니다." />
      {!current ? (
        <Card className="p-6 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700"><CreditCard size={23} aria-hidden /></div>
          <h2 className="mt-4 text-lg font-bold text-ink-900">아직 구매한 이용권이 없습니다</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">축제 기간을 선택한 뒤 이용권을 준비할 수 있습니다.</p>
          <Link href="/plans" className="mt-5 inline-flex h-12 items-center justify-center rounded-md bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-600">이용권 살펴보기</Link>
        </Card>
      ) : (
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-brand-700">{STATUS[current.status]}</p>
              <h2 className="mt-1 text-xl font-bold text-ink-900">{planName(current.plan)}</h2>
            </div>
            <span className="rounded-full bg-ink-50 px-3 py-1 text-xs font-semibold text-ink-600">1회 이용권</span>
          </div>
          <dl className="mt-6 divide-y divide-ink-200 border-y border-ink-200 text-sm">
            <div className="flex justify-between gap-4 py-4"><dt className="text-ink-500">시작</dt><dd className="text-right font-semibold text-ink-900">{DATE.format(current.periodStart)}</dd></div>
            <div className="flex justify-between gap-4 py-4"><dt className="text-ink-500">종료</dt><dd className="text-right font-semibold text-ink-900">{DATE.format(current.periodEnd)}</dd></div>
            <div className="flex justify-between gap-4 py-4"><dt className="text-ink-500">결제 서비스</dt><dd className="font-semibold text-ink-900">{current.provider === "groble" ? "그로블" : current.provider}</dd></div>
          </dl>
        </Card>
      )}

      <Banner tone="info" className="mt-5">
        결제 취소·환불 기준과 문의 경로는 최종 정책이 확정된 뒤 이 화면에 안내합니다. 손님 주문대금과 부스벨 이용료는 서로 별개입니다.
      </Banner>

      <Link href="/app/account" className="mt-6 inline-flex h-12 items-center text-sm font-semibold text-ink-600 hover:text-ink-900">← 내 계정으로</Link>
    </PageShell>
  );
}
