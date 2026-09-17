"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  Banner,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
} from "@/components/ui";
import { FESTIVAL_PLANS, PLAN_COMMON_FEATURES, festivalPlanByKey, formatWon, type FestivalPlanKey } from "@/lib/billing/plans";
import { festivalPeriodLabel } from "@/lib/billing/period";
import type { EntitlementStatus } from "@/lib/policy";
import { PlanCard } from "./plan-card";
import { startCheckoutAction } from "@/app/plans/actions";

const ACTIVE = new Set<EntitlementStatus>(["scheduled", "active", "grace", "cancelled-valid", "pilot"]);

export function PlanSelector({
  minDate,
  role,
  emailVerified,
  entitlement,
  payablePlans = [],
}: {
  minDate: string;
  role: "owner" | "staff";
  emailVerified: boolean;
  entitlement: EntitlementStatus;
  /** 그로블 결제창 매핑이 갖춰진 플랜. 비어 있으면 결제는 아직 열리지 않는다 (서버가 정본). */
  payablePlans?: FestivalPlanKey[];
}) {
  const [startDate, setStartDate] = useState("");
  const [selectedKey, setSelectedKey] = useState<FestivalPlanKey | "">("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedPlan = useMemo(() => festivalPlanByKey(selectedKey), [selectedKey]);
  const periodLabel = selectedPlan ? festivalPeriodLabel(startDate, selectedPlan.days) : null;
  const hasCurrentAccess = ACTIVE.has(entitlement);
  const canChoose = role === "owner" && !hasCurrentAccess;
  const readyToReview = canChoose && emailVerified && Boolean(periodLabel && selectedPlan);
  const payable = Boolean(selectedPlan && payablePlans.includes(selectedPlan.key));

  async function goToCheckout() {
    if (!selectedPlan || pending) return;
    setPending(true);
    setError(null);
    const result = await startCheckoutAction({ planKey: selectedPlan.key, startDate });
    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }
    // 결제창은 그로블에 있다. 주소는 서버가 만든 것만 쓴다.
    window.location.assign(result.url);
  }

  return (
    <div>
      {role === "staff" && (
        <Banner tone="warn" className="mb-6">플랜 구매는 주인 계정만 할 수 있습니다. 주인 계정에 이용권 선택을 요청해 주세요.</Banner>
      )}
      {role === "owner" && !emailVerified && (
        <Banner tone="info" className="mb-6">
          이메일 인증이 끝나지 않은 예전 가입입니다. 플랜은 살펴볼 수 있고, 결제하려면 같은 이메일로 다시 가입해 주세요.
        </Banner>
      )}
      {hasCurrentAccess && (
        <Banner tone="info" className="mb-6">
          현재 사용할 수 있는 이용권이 있습니다. 중복 구매 정책이 확정되기 전에는 새 결제를 받지 않습니다.
        </Banner>
      )}

      <section aria-labelledby="festival-date-title" className="rounded-xl border border-ink-200 bg-white p-5 sm:p-6">
        <h2 id="festival-date-title" className="text-lg font-bold text-ink-900">축제 시작일</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-600">
          미리 결제해도 기간이 줄지 않도록 실제 운영을 시작할 날짜를 기준으로 계산합니다.
        </p>
        <div className="mt-4 max-w-[280px]">
          <Label htmlFor="festival-start">시작 날짜</Label>
          <Input
            id="festival-start"
            type="date"
            min={minDate}
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            disabled={!canChoose}
            className="mt-2 h-12 bg-white"
          />
        </div>
        {startDate && !selectedPlan && <p className="mt-2 text-sm text-ink-500">이제 아래에서 이용권을 선택해 주세요.</p>}
      </section>

      <fieldset className="mt-8" disabled={!canChoose}>
        <legend className="text-xl font-bold text-ink-900">이용권을 선택하세요</legend>
        <p className="mt-2 text-sm leading-relaxed text-ink-600">기능은 모두 같고 이용 기간과 기기 수가 다릅니다. 가격은 VAT 포함입니다.</p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {FESTIVAL_PLANS.map((plan) => (
            <PlanCard
              key={plan.key}
              plan={plan}
              selected={selectedKey === plan.key}
              disabled={!canChoose}
              onSelect={() => setSelectedKey(plan.key)}
            />
          ))}
        </div>
      </fieldset>

      <section aria-labelledby="common-features-title" className="mt-8 rounded-xl border border-ink-200 bg-white p-5 sm:p-6">
        <h2 id="common-features-title" className="font-bold text-ink-900">모든 이용권에 기본 기능이 함께 들어갑니다</h2>
        <ul className="mt-4 grid gap-3 text-sm text-ink-700 sm:grid-cols-2 lg:grid-cols-3">
          {PLAN_COMMON_FEATURES.map((feature) => (
            <li key={feature} className="flex items-center gap-2">
              <span aria-hidden className="size-1.5 rounded-full bg-brand-500" />{feature}
            </li>
          ))}
        </ul>
        <p className="mt-5 border-t border-ink-200 pt-4 text-sm leading-relaxed text-ink-700">
          손님 주문대금은 부스 계좌나 현금으로 직접 받습니다. 이 화면의 이용료는 부스벨 서비스 사용료입니다.
        </p>
      </section>

      <div className="mt-8 rounded-xl border border-ink-200 bg-white p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
        <div>
          <p className="font-bold text-ink-900">{selectedPlan ? selectedPlan.name : "이용권을 선택해 주세요"}</p>
          <p className="mt-1 text-sm text-ink-600">
            {periodLabel ?? "시작일과 축제 기간을 선택하면 실제 이용 시간이 표시됩니다."}
          </p>
        </div>

        <div className="mt-4 sm:mt-0 sm:shrink-0">
          {!emailVerified && role === "owner" && !hasCurrentAccess ? (
            <Link
              href="/signup"
              className="inline-flex h-12 w-full items-center justify-center rounded-md bg-brand-700 px-5 text-[15px] font-semibold text-white hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:w-auto"
            >
              다시 가입 후 결제
            </Link>
          ) : (
            <Dialog>
              <DialogTrigger asChild>
                <Button type="button" disabled={!readyToReview} className="w-full sm:w-auto">선택 내용 확인</Button>
              </DialogTrigger>
              <DialogContent aria-describedby="checkout-description">
                <DialogHeader>
                  <DialogTitle>{selectedPlan?.name ?? "선택한 이용권"}</DialogTitle>
                  <DialogDescription id="checkout-description">그로블 결제창으로 이동하기 전에 이용 기간을 확인합니다.</DialogDescription>
                </DialogHeader>
                <dl className="rounded-lg bg-ink-50 p-4 text-sm">
                  <div className="flex justify-between gap-4"><dt className="text-ink-500">이용 기간</dt><dd className="text-right font-semibold text-ink-900">{periodLabel}</dd></div>
                  <div className="mt-3 flex justify-between gap-4"><dt className="text-ink-500">결제 방식</dt><dd className="font-semibold text-ink-900">1회 결제</dd></div>
                  <div className="mt-3 flex justify-between gap-4"><dt className="text-ink-500">가격</dt><dd className="font-semibold text-ink-900">{selectedPlan ? formatWon(selectedPlan.price) : "—"}</dd></div>
                </dl>
                <Banner tone="info">결제는 그로블 결제창에서 진행됩니다. 결제 확인이 끝날 때까지 다시 결제하지 마세요.</Banner>
                {error && <Banner tone="warn">{error}</Banner>}
                <DialogFooter>
                  <DialogClose asChild><Button type="button" variant="ghost">다시 선택</Button></DialogClose>
                  {payable ? (
                    <Button type="button" onClick={goToCheckout} disabled={pending}>
                      <ExternalLink size={17} aria-hidden /> {pending ? "결제창을 여는 중…" : "그로블에서 결제하기"}
                    </Button>
                  ) : (
                    <Button type="button" disabled>
                      <ExternalLink size={17} aria-hidden /> 결제 준비 중
                    </Button>
                  )}
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>
    </div>
  );
}
