/** K4. 멀리서 보는 읽기 전용 호출 화면. */
import { redirect } from "next/navigation";
import { businessDay, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { getKioskSession, kioskAccess, kioskContext } from "@/lib/kiosk";
import { authorize } from "@/lib/policy";
import { DisplayBoard } from "./display-board";

export default async function Page() {
  const session = await getKioskSession();
  if (!session) redirect("/k/pair");
  if (session.mode !== "display") redirect("/k/menu");
  if (!authorize(kioskAccess(session), "order.read-display").allowed) {
    return <main className="flex min-h-dvh items-center justify-center bg-ink-900 px-6 text-center text-3xl font-bold text-white">현재 주문 현황을 표시할 수 없습니다</main>;
  }
  const result = await withBooth(kioskContext(session), async (tx) => {
    const day = await businessDay.getOpenBusinessDay(tx);
    return day ? orders.listForDisplay(tx, day.serviceDate) : [];
  });
  return <DisplayBoard boothName={session.boothName} orders={result} />;
}
