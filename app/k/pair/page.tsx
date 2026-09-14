/** K0. 미등록 태블릿의 1회용 코드 연결. */
import { redirect } from "next/navigation";
import { BellRing } from "lucide-react";
import { Card } from "@/components/ui";
import { getKioskSession } from "@/lib/kiosk";
import { PairForm } from "./pair-form";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "기기 연결" };

export default async function Page() {
  const session = await getKioskSession();
  if (session) redirect(session.mode === "display" ? "/k/display" : "/k/menu");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-50 px-4 py-8">
      <Card className="w-full max-w-[460px] p-6 sm:p-8">
        <div className="flex size-12 items-center justify-center rounded-xl bg-brand-700 text-white"><BellRing size={24} aria-hidden /></div>
        <p className="mt-6 text-xs font-bold tracking-[.05em] text-brand-700">K0 · 기기 연결</p>
        <h1 className="mt-1 text-2xl font-bold text-ink-900">이 태블릿을 부스에 연결해요</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-600">연결 코드는 5분 동안 한 번만 사용할 수 있습니다.</p>
        <PairForm />
      </Card>
    </main>
  );
}
