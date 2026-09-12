/** K2. 장바구니와 결제 방법 선택. */
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { booth } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { getKioskSession, kioskAccess, kioskContext } from "@/lib/kiosk";
import { authorize } from "@/lib/policy";
import { KioskUnavailable } from "../kiosk-unavailable";
import { CartCheckout } from "./cart-checkout";

export default async function Page() {
  const session = await getKioskSession();
  if (!session) redirect("/k/pair");
  if (session.mode !== "order") redirect("/k/display");
  if (!authorize(kioskAccess(session), "order.create").allowed) return <KioskUnavailable boothName={session.boothName} reason="inactive" />;
  const info = await withBooth(kioskContext(session), (tx) => booth.kioskPaymentInfo(tx));
  return (
    <main className="mx-auto min-h-dvh max-w-[680px] px-4 py-5 sm:px-6 sm:py-8">
      <Link href="/k/menu" className="inline-flex min-h-12 items-center gap-2 font-semibold text-ink-600"><ArrowLeft size={20} /> 메뉴로</Link>
      <h1 className="mb-6 mt-2 text-3xl font-bold text-ink-900">주문을 확인해 주세요</h1>
      <CartCheckout transferAvailable={Boolean(info?.accountHolder && info.bankName && info.accountNumberEnc)} />
    </main>
  );
}
