import { unavailableReason } from "@/lib/kiosk/view";
/** K1. 손님 주문 메뉴. */
import { redirect } from "next/navigation";
import { booth, businessDay, menu } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { getKioskSession, kioskAccess, kioskContext } from "@/lib/kiosk";
import { authorize } from "@/lib/policy";
import { KioskUnavailable } from "../kiosk-unavailable";
import { MenuGrid } from "./menu-grid";

export default async function Page() {
  const session = await getKioskSession();
  if (!session) redirect("/k/pair");
  if (session.mode !== "order") redirect("/k/display");
  if (!authorize(kioskAccess(session), "menu.read").allowed)
    return <KioskUnavailable boothName={session.boothName} reason={unavailableReason(session)} />;
  const data = await withBooth(kioskContext(session), async (tx) => ({
    info: await booth.current(tx),
    day: await businessDay.getOpenBusinessDay(tx),
    latestDay: await businessDay.getLatestBusinessDay(tx),
    items: await menu.listForKiosk(tx),
  }));
  if (!data.info || data.info.status !== "active")
    return <KioskUnavailable boothName={session.boothName} reason={unavailableReason(session)} />;
  if (!data.day)
    return (
      <KioskUnavailable
        boothName={session.boothName}
        reason={data.latestDay?.closedAt ? "closed" : "not-open"}
      />
    );
  return (
    <MenuGrid
      items={data.items}
      scope={`${session.kioskId}:${data.day.id}`}
      boothName={session.boothName}
    />
  );
}
