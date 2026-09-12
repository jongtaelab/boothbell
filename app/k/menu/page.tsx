/** K1. 손님 주문 메뉴. */
import { redirect } from "next/navigation";
import { booth, businessDay, menu, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { getKioskSession, kioskAccess, kioskContext } from "@/lib/kiosk";
import { authorize } from "@/lib/policy";
import { KioskUnavailable } from "../kiosk-unavailable";
import { MenuGrid } from "./menu-grid";

export default async function Page() {
  const session = await getKioskSession();
  if (!session) redirect("/k/pair");
  if (session.mode !== "order") redirect("/k/display");
  if (!authorize(kioskAccess(session), "menu.read").allowed) return <KioskUnavailable boothName={session.boothName} reason="inactive" />;
  const data = await withBooth(kioskContext(session), async (tx) => ({
    info: await booth.current(tx),
    day: await businessDay.getOpenBusinessDay(tx),
    latestDay: await businessDay.getLatestBusinessDay(tx),
    items: await menu.listForKiosk(tx),
    calls: await orders.listOwnRecentCompleted(tx),
  }));
  if (!data.info || data.info.status !== "active") return <KioskUnavailable boothName={session.boothName} reason="inactive" />;
  if (!data.day) return <KioskUnavailable boothName={session.boothName} reason={data.latestDay?.closedAt ? "closed" : "not-open"} />;
  return (
    <main className="mx-auto min-h-dvh max-w-[1100px] px-3 pb-6 pt-4 sm:px-6">
      {data.calls.length > 0 && <div className="mb-4 rounded-xl bg-brand-700 px-4 py-3 text-center font-bold text-white" role="status">준비됐어요 · {data.calls.map((call) => `${call.queueNumber}번`).join(" · ")}</div>}
      <header className="mb-5"><p className="text-sm font-semibold text-brand-700">{session.boothName}</p><h1 className="mt-1 text-3xl font-bold text-ink-900">메뉴를 골라 주세요</h1></header>
      <MenuGrid items={data.items} />
    </main>
  );
}
