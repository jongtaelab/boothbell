/** K4. 멀리서 보는 읽기 전용 호출 화면. */
import { unavailableReason } from "@/lib/kiosk/view";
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
    return <DisplayBoard boothName={session.boothName} orders={[]} initialBlockedReason={unavailableReason(session)} />;
  }
  const result = await withBooth(kioskContext(session), async (tx) => {
    const day =
      (await businessDay.getOpenBusinessDay(tx)) ??
      (await businessDay.getLatestBusinessDay(tx));
    return day ? orders.listForDisplay(tx, day.serviceDate) : [];
  });
  return <DisplayBoard boothName={session.boothName} orders={result} />;
}
