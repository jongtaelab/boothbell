"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BellRing, RefreshCw } from "lucide-react";
import { Button, Card } from "@/components/ui";

export function KioskUnavailable({ boothName, reason }: { boothName: string; reason: "not-open" | "inactive" | "closed" }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), 3_000);
    return () => window.clearInterval(timer);
  }, [router]);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-50 px-4 py-8 text-center">
      <Card className="w-full max-w-lg p-8 sm:p-12">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700"><BellRing size={28} /></div>
        <p className="mt-6 font-semibold text-brand-700">{boothName}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink-900">{reason === "closed" ? "오늘 영업이 끝났어요" : reason === "not-open" ? "곧 시작해요" : "지금은 주문을 받지 않아요"}</h1>
        <p className="mt-3 text-ink-600">{reason === "closed" ? "이용해 주셔서 감사합니다. 다음 영업을 시작하면 화면이 자동으로 바뀝니다." : "운영자가 영업을 시작하면 이 화면이 자동으로 바뀝니다."}</p>
        <Button type="button" variant="ghost" className="mt-8" onClick={() => router.refresh()}><RefreshCw size={18} /> 다시 확인</Button>
      </Card>
    </main>
  );
}
