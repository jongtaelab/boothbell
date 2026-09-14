"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Input, Label } from "@/components/ui";
import { openBusinessDayAction } from "./_actions/operations";

export function StartBusinessDay({ boothName, today }: { boothName: string; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [cash, setCash] = useState("0");
  const submit = () => startTransition(async () => {
    const result = await openBusinessDayAction({ serviceDate: today, openingCash: cash });
    if (!result.ok) toast.error(result.error);
    else { toast.success("영업을 시작했습니다"); router.refresh(); }
  });
  return <main className="mx-auto w-full max-w-[560px] px-4 py-10 sm:px-6"><Card className="p-6 sm:p-8"><div className="flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><CalendarDays size={24} /></div><p className="mt-6 text-sm font-semibold text-brand-700">{boothName}</p><h1 className="mt-1 text-3xl font-bold text-ink-900">오늘 영업을 시작할까요?</h1><p className="mt-2 text-ink-600">영업을 시작해야 주문 태블릿에서 메뉴가 열립니다.</p><div className="mt-7 space-y-5"><div><Label htmlFor="service-date">영업일</Label><Input id="service-date" type="date" className="mt-2" value={today} readOnly /></div><div><Label htmlFor="opening-cash">시작 현금</Label><Input id="opening-cash" type="number" min={0} step={1000} inputMode="numeric" className="mt-2" value={cash} onChange={(event) => setCash(event.target.value)} /><p className="mt-2 text-sm text-ink-500">현금함에 미리 들어 있는 금액입니다. 없으면 0원으로 시작하세요.</p></div><Button type="button" size="lg" className="w-full" onClick={submit} loading={pending} loadingText="시작하는 중">영업 시작</Button></div></Card></main>;
}
