import { unavailableReason } from "@/lib/kiosk/view";
/** K3. 주문 완료와 부스 직접 결제 안내. */
import { redirect } from "next/navigation";
import { z } from "zod";
import { booth, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { decrypt } from "@/lib/crypto";
import { getKioskSession, kioskAccess, kioskContext } from "@/lib/kiosk";
import { authorize } from "@/lib/policy";
import { KioskUnavailable } from "../kiosk-unavailable";
import { smsDeliveryConfigured } from "@/lib/notify/config";
import { MissingOrder } from "./missing-order";
import { DoneView } from "./done-view";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const session = await getKioskSession();
  if (!session) redirect("/k/pair");
  if (session.mode !== "order") redirect("/k/display");
  if (!authorize(kioskAccess(session), "order.read-own").allowed)
    return <KioskUnavailable boothName={session.boothName} reason={unavailableReason(session)} />;
  const id = z
    .string()
    .uuid()
    .safeParse((await searchParams).order);
  if (!id.success) return <MissingOrder />;
  const data = await withBooth(kioskContext(session), async (tx) => ({
    order: await orders.getOwnOrder(tx, id.data),
    info: await booth.kioskPaymentInfo(tx),
  }));
  if (!data.order || !data.info) return <MissingOrder />;
  let accountNumber = "";
  if (data.order.status === "PENDING" && data.info.accountNumberEnc) {
    try {
      accountNumber = decrypt(data.info.accountNumberEnc);
    } catch {
      /* Preserve order guidance when payment details are unavailable. */
    }
  }
  return (
    <main className="mx-auto min-h-dvh max-w-[620px] px-4 py-6 sm:px-6 sm:py-10">
      <DoneView
        order={data.order}
        payment={{
          accountHolder: data.info.accountHolder,
          bankName: data.info.bankName,
          accountNumber,
          qrImageUrl: data.info.qrImageUrl,
          notifyEnabled: data.info.notifyEnabled && smsDeliveryConfigured(),
        }}
      />
    </main>
  );
}
