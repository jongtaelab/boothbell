"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Banner, Button, Checkbox, Input, Label } from "@/components/ui";
import { festivalPeriodLabel } from "@/lib/billing/period";
import { changeStartDateAction } from "./actions";

export function StartDateForm({ currentDate, today, days }: { currentDate: string; today: string; days: number }) {
  const [state, action, pending] = useActionState(changeStartDateAction, null);
  const [date, setDate] = useState(currentDate);
  const isToday = date === today;
  const period = useMemo(() => festivalPeriodLabel(date, days), [date, days]);
  useEffect(() => { if (state?.ok) toast.success("이용권 시작일을 변경했습니다"); }, [state]);

  return (
    <form action={action} className="mt-5 rounded-xl border border-ink-200 bg-ink-25 p-4 sm:p-5">
      <h3 className="font-bold text-ink-900">시작일 변경</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-600">영업이나 주문을 시작하기 전까지만 바꿀 수 있습니다. 이용 시간은 그대로 유지됩니다.</p>
      {state?.ok === false && <Banner tone="danger" className="mt-4">{state.error}</Banner>}
      <div className="mt-4 max-w-xs space-y-2">
        <Label htmlFor="startDate">새 시작일</Label>
        <Input id="startDate" name="startDate" type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} required />
      </div>
      {period && <p className="mt-3 text-sm font-semibold text-ink-800">변경 후 {period}</p>}
      {isToday && (
        <label className="mt-4 flex items-start gap-3 rounded-lg border border-warn-line bg-white p-3 text-sm leading-relaxed text-ink-700">
          <Checkbox name="confirmedElapsed" required />
          <span>오늘 00:00부터 이미 지난 시간도 이용 기간에 포함되는 것을 확인했습니다.</span>
        </label>
      )}
      <Button type="submit" className="mt-4" loading={pending} loadingText="변경하는 중" disabled={date === currentDate}>시작일 변경</Button>
    </form>
  );
}
