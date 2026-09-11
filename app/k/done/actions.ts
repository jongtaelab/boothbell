"use server";

import { z } from "zod";
import { encrypt } from "@/lib/crypto";
import { orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { getKioskSession, kioskContext } from "@/lib/kiosk";

export type ContactState = { ok?: boolean; error?: string };

export async function saveContactAction(_previous: ContactState, data: FormData): Promise<ContactState> {
  const session = await getKioskSession();
  if (!session || session.mode !== "order") return { error: "기기를 다시 연결해 주세요" };
  const parsed = z.object({
    orderId: z.string().uuid(),
    phone: z.string().transform((value) => value.replace(/\D/g, "")).refine((value) => /^01\d{8,9}$/.test(value), "휴대전화 번호를 확인해 주세요"),
    consent: z.literal("on", { errorMap: () => ({ message: "알림과 주문 관련 연락에 동의해 주세요" }) }),
  }).safeParse({ orderId: data.get("orderId"), phone: data.get("phone"), consent: data.get("consent") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요" };
  const updated = await withBooth(kioskContext(session), (tx) => orders.setKioskContact(tx, parsed.data.orderId, encrypt(parsed.data.phone)));
  return updated ? { ok: true } : { error: "이미 저장했거나 알림을 신청할 수 없는 주문입니다" };
}
