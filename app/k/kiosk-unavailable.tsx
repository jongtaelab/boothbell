"use client";

import { unavailableMessages, type UnavailableReason } from "@/lib/kiosk/view";
import { useEffect } from "react";
import { useKioskStatus } from "./use-kiosk-status";
import { useKioskCart } from "./cart-store";
import { useRouter } from "next/navigation";
import { BellRing, RefreshCw } from "lucide-react";
import { Button, Card } from "@/components/ui";

export function KioskUnavailable({
  boothName,
  reason,
  poll = true,
}: {
  poll?: boolean;
  boothName: string;
  reason: UnavailableReason;
}) {
  const router = useRouter();
  const { status, disconnected, reload } = useKioskStatus("order", {
    interval: 5000,
    enabled: poll,
  });
  const cart = useKioskCart();
  useEffect(() => {
    if (cart.ready) cart.clear();
  }, [cart.ready, cart.clear]);
  useEffect(() => {
    if (status?.available) router.replace("/k/menu");
  }, [status?.available, router]);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-50 px-4 py-8 text-center">
      <Card className="w-full max-w-lg p-8 sm:p-12">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <BellRing size={28} />
        </div>
        <p className="mt-6 font-semibold text-brand-700">{boothName}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink-900">
          {unavailableMessages[status?.reason ?? reason].title}
        </h1>
        <p className="mt-3 text-ink-600">
          {unavailableMessages[status?.reason ?? reason].description}
        </p>
        {disconnected && (
          <p role="status" className="mt-4 text-danger">
            인터넷 연결을 확인해 주세요
          </p>
        )}
        <Button
          type="button"
          variant="ghost"
          className="mt-8"
          onClick={() => {
            reload();
            router.refresh();
          }}
        >
          <RefreshCw size={18} /> 다시 확인
        </Button>
      </Card>
    </main>
  );
}
