/** K4. 멀리서 보는 읽기 전용 호출 화면. */
import { unavailableReason } from "@/lib/kiosk/view";
import { businessDay, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { kioskAccess, kioskContext, requireKioskPage } from "@/lib/kiosk";
import { authorize } from "@/lib/policy";
import { DisplayBoard } from "./display-board";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "호출 화면" };

export default async function Page() {
  const session = await requireKioskPage("display");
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
