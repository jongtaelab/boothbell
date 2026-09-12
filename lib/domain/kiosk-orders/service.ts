import "server-only";

import type { ClientMeta } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { encrypt } from "@/lib/crypto";
import { booth, businessDay, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import type { KioskSession } from "@/lib/kiosk";
import { kioskAccess, kioskContext } from "@/lib/kiosk";
import { assertAuthorized } from "@/lib/policy";
import { smsDeliveryConfigured } from "@/lib/notify/config";

export async function createKioskOrder(
  session: KioskSession,
  value: {
    paymentMethod: "transfer" | "cash";
    idempotencyKey: string;
    lines: Array<{ menuItemId: string; quantity: number }>;
  },
  meta?: ClientMeta,
) {
  assertAuthorized(kioskAccess(session), "order.create");
  return withBooth(kioskContext(session), async (tx) => {
    const day = await businessDay.requireOpenBusinessDay(tx);
    const created = await orders.createOrder(tx, { serviceDate: day.serviceDate, ...value });
    if (!created.deduped) {
      await writeAudit(tx, {
        actor: kioskContext(session), action: "order.created", targetType: "order", targetId: created.order.id,
        after: {
          queueNumber: created.order.queueNumber,
          totalAmount: created.order.totalAmount,
          paymentMethod: created.order.paymentMethod,
          itemCount: value.lines.reduce((sum, line) => sum + line.quantity, 0),
        },
        meta,
      });
    }
    return created;
  });
}

export async function saveKioskContact(
  session: KioskSession,
  orderId: string,
  phone: string,
  meta?: ClientMeta,
) {
  assertAuthorized(kioskAccess(session), "contact.write-own");
  if (!smsDeliveryConfigured()) return false;
  return withBooth(kioskContext(session), async (tx) => {
    const settings = await booth.settings(tx);
    if (!settings?.notifyEnabled) return false;
    const updated = await orders.setKioskContact(tx, orderId, encrypt(phone));
    if (!updated) return false;
    await writeAudit(tx, {
      actor: kioskContext(session), action: "order.contact_saved", targetType: "order", targetId: orderId,
      after: { notifyConsent: true }, meta,
    });
    return true;
  });
}
