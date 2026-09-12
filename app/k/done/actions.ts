"use server";

import { z } from "zod";
import { clientMeta } from "@/lib/auth";
import { saveKioskContact } from "@/lib/domain/kiosk-orders";
import { getKioskSession } from "@/lib/kiosk";
import { actionError } from "@/lib/action-error";

export type ContactState = { ok?: boolean; error?: string };

export async function saveContactAction(
  _previous: ContactState,
  data: FormData,
): Promise<ContactState> {
  let session;
  try {
    session = await getKioskSession();
  } catch {
    return { error: "연결을 확인하지 못했어요. 잠시 후 다시 신청해 주세요" };
  }
  if (!session || session.mode !== "order")
    return { error: "기기를 다시 연결해 주세요" };
  const parsed = z
    .object({
      orderId: z.string().uuid(),
      phone: z
        .string()
        .transform((value) => value.replace(/\D/g, ""))
        .refine(
          (value) => /^01\d{8,9}$/.test(value),
          "휴대전화 번호를 확인해 주세요",
        ),
      consent: z.literal("on", {
        errorMap: () => ({ message: "알림과 주문 관련 연락에 동의해 주세요" }),
      }),
    })
    .safeParse({
      orderId: data.get("orderId"),
      phone: data.get("phone"),
      consent: data.get("consent"),
    });
  if (!parsed.success)
    return {
      error: parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요",
    };
  try {
    const updated = await saveKioskContact(
      session,
      parsed.data.orderId,
      parsed.data.phone,
      await clientMeta(),
    );
    return updated
      ? { ok: true }
      : { error: "이미 저장했거나 알림을 신청할 수 없는 주문입니다" };
  } catch (error) {
    return { error: actionError(error, "알림 신청을 저장하지 못했습니다") };
  }
}
