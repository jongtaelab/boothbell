"use client";

import { CalendarDays, Check } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  comparePrice,
  formatWon,
  planDevicesLabel,
  planPeriodLabel,
  savingsRate,
  type FestivalPlan,
} from "@/lib/billing/plans";

export function PlanCard({
  plan,
  selected,
  disabled,
  onSelect,
}: {
  plan: FestivalPlan;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  const compare = comparePrice(plan);
  const rate = savingsRate(plan);
  return (
    <label
      className={cn(
        "relative flex min-h-[248px] cursor-pointer flex-col rounded-xl border bg-white p-5 transition-colors",
        selected ? "border-brand-700 ring-2 ring-brand-700/15" : "border-ink-200 hover:border-ink-300",
        disabled && "cursor-not-allowed opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-bold text-ink-900">{plan.name}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-600">{plan.description}</p>
        </div>
        <input
          type="radio"
          name="festivalPlan"
          value={plan.key}
          checked={selected}
          disabled={disabled}
          onChange={onSelect}
          className="mt-1 size-5 accent-brand-700"
          aria-label={`${plan.name} 선택`}
        />
      </div>

      <div className="mt-6 flex items-center gap-2 text-brand-700">
        <CalendarDays size={18} aria-hidden />
        <strong className="text-2xl">{plan.days === 1 ? "1일" : `최대 ${plan.days}일`}</strong>
      </div>
      <p className="mt-2 text-sm text-ink-500">
        {planPeriodLabel(plan)} · 총 {plan.days * 24 + 6}시간
      </p>
      <p className="mt-1 text-sm font-semibold text-ink-700">{planDevicesLabel(plan)}</p>

      <div className="mt-auto pt-6">
        {compare !== null && (
          <p className="text-xs text-ink-500"><s>{formatWon(compare)}</s> 1일권 {plan.days}장 기준</p>
        )}
        <p className="mt-1 flex items-baseline gap-2">
          <span className="text-2xl font-bold text-ink-900">{formatWon(plan.price)}</span>
          {rate !== null && <span className="text-sm font-bold text-brand-700">{rate}% 절약</span>}
        </p>
        <p className="mt-1 text-xs text-ink-500">VAT 포함 · 1회 결제</p>
      </div>

      {selected && (
        <span className="absolute -top-3 left-5 inline-flex items-center gap-1 rounded-full bg-brand-700 px-3 py-1 text-xs font-bold text-white">
          <Check size={13} aria-hidden /> 선택됨
        </span>
      )}
    </label>
  );
}
