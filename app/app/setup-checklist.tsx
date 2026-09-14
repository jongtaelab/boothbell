"use client";

import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Circle, Landmark, ListChecks, TabletSmartphone } from "lucide-react";
import { toast } from "sonner";
import { Button, Card } from "@/components/ui";
import type { SetupReadiness } from "@/lib/db/repo/booth";
import { completeSetupAction } from "./_actions/operations";

const STEPS = [
  { key: "payment" as const, title: "입금 정보", description: "예금주·은행·계좌번호를 저장해요.", href: "/app/settings", action: "입금 정보 입력", icon: Landmark },
  { key: "menu" as const, title: "판매 메뉴", description: "손님이 고를 메뉴를 하나 이상 켜 둬요.", href: "/app/menu", action: "메뉴 등록", icon: ListChecks },
  { key: "orderDevice" as const, title: "주문 기기", description: "주문용 태블릿을 코드로 실제 연결해요.", href: "/app/devices", action: "기기 연결", icon: TabletSmartphone },
];

export function SetupChecklist({ boothName, readiness, owner }: { boothName: string; readiness: SetupReadiness; owner: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const ready = Object.values(readiness).every(Boolean);
  const finish = () => startTransition(async () => {
    const result = await completeSetupAction();
    if (!result.ok) toast.error(result.error);
    else { toast.success("세팅을 마쳤습니다. 이제 영업을 시작할 수 있어요"); router.refresh(); }
  });
  return <main className="mx-auto w-full max-w-[560px] px-4 py-10 sm:px-6">
    <div><p className="text-sm font-bold text-brand-700">{boothName}</p><h1 className="mt-2 text-3xl font-black text-ink-900">영업 준비를 끝내요</h1><p className="mt-3 leading-relaxed text-ink-600">세 가지만 끝내면 주문을 받을 수 있어요. 보통 5분이면 충분합니다.</p></div>
    <div className="mt-7 space-y-3">{STEPS.map(({ key, title, description, href, action, icon: Icon }, index) => {
      const done = readiness[key];
      return <Card key={key} className="p-4"><div className="flex items-start gap-3"><div className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${done ? "bg-brand-700 text-white" : "bg-ink-50 text-ink-500"}`}>{done ? <Check size={22} /> : <Icon size={22} />}</div><div className="min-w-0 flex-1"><p className="text-xs font-bold text-ink-500">{index + 1}단계</p><h2 className="font-bold text-ink-900">{title}</h2><p className="mt-1 text-sm text-ink-600">{description}</p>{!done && owner && <Link href={href} className="mt-3 inline-flex min-h-11 items-center font-bold text-brand-700">{action} <span aria-hidden>→</span></Link>}</div>{done && <span className="text-sm font-bold text-brand-700">완료</span>}</div></Card>;
    })}</div>
    {owner ? <Button type="button" size="lg" className="mt-6 w-full" disabled={!ready} loading={pending} loadingText="확인하는 중" onClick={finish}>{ready ? <Check size={19} /> : <Circle size={19} />} 세팅 완료 · 영업 준비하기</Button> : <p className="mt-6 rounded-xl bg-ink-50 p-4 text-sm text-ink-600">부스 주인이 세팅을 완료하면 주문 화면이 열립니다.</p>}
    {!ready && <p className="mt-3 text-center text-sm text-ink-500">남은 항목을 완료하면 버튼이 활성화됩니다.</p>}
  </main>;
}
