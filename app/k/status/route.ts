import { z } from "zod";
import { getKioskSession, kioskAccess, kioskContext } from "@/lib/kiosk";
import { authorize } from "@/lib/policy";
import { withBooth } from "@/lib/db/tx";
import { businessDay, menu, orders } from "@/lib/db/repo";
import { unavailableReason, type KioskStatus } from "@/lib/kiosk/view";

const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(request: Request) {
  try {
    const session = await getKioskSession();
    if (!session) return reply({ reauth: true }, 401);
    const operation =
      session.mode === "display" ? "order.read-display" : "menu.read";
    if (!authorize(kioskAccess(session), operation).allowed)
      return reply({
        mode: session.mode,
        available: false,
        reason: unavailableReason(session),
        scope: "",
        boothName: session.boothName,
        calls: [],
      });
    const query = new URL(request.url).searchParams;
    const orderId = z.string().uuid().safeParse(query.get("order"));
    const data = await withBooth(
      kioskContext(session),
      async (tx): Promise<KioskStatus> => {
        const open = await businessDay.getOpenBusinessDay(tx);
        const latest = open ?? (await businessDay.getLatestBusinessDay(tx));
        const available = session.boothStatus === "active" && Boolean(open);
        const calls =
          session.mode === "display"
            ? latest
              ? await orders.listForDisplay(tx, latest.serviceDate)
              : []
            : open
              ? (await orders.listOwnRecentCompleted(tx, open.serviceDate)).map((c, i) => ({
                  id: String(i),
                  queueNumber: c.queueNumber,
                  status: "COMPLETED" as const,
                }))
              : [];
        const own =
          session.mode === "order" && orderId.success
            ? await orders.getOwnOrder(tx, orderId.data)
            : null;
        return {
          mode: session.mode,
          boothName: session.boothName,
          available,
          reason: latest?.closedAt ? "closed" : "not-open",
          scope: open ? `${session.kioskId}:${open.id}` : "",
          calls: calls.map((c) => ({
            id: c.id,
            queueNumber: c.queueNumber,
            status: c.status,
          })),
          ...(session.mode === "order" && query.get("menu") === "1"
            ? { items: await menu.listForKiosk(tx) }
            : {}),
          ...(session.mode === "order" && orderId.success
            ? {
                order: own
                  ? {
                      id: own.id,
                      status: own.status,
                      paymentMethod: own.paymentMethod,
                      notifyConsent: own.notifyConsent,
                    }
                  : null,
              }
            : {}),
        };
      },
    );
    return reply(data);
  } catch {
    return reply({ error: "연결을 확인하지 못했습니다" }, 503);
  }
}
