import { z } from "zod";

/** 관리자 비밀번호는 부스 계정(10자)보다 길게 잡는다 — 이 계정 하나가 모든 부스를 본다. */
export const adminPassword = z
  .string({ required_error: "비밀번호를 입력해 주세요." })
  .min(12, "관리자 비밀번호는 12자 이상이어야 합니다.")
  .max(128, "비밀번호는 128자 이하여야 합니다.");

/** 메일로 받는 6자리 코드. */
export const adminEmailCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "6자리 숫자 코드를 입력해 주세요.");
export const adminReason = z
  .string()
  .trim()
  .min(3, "사유를 3자 이상 적어 주세요.")
  .max(300, "사유는 300자까지 적어 주세요.");
export const adminTarget = z.object({ boothId: z.string().uuid(), reason: adminReason });
export const boothStateInput = adminTarget.extend({ suspend: z.boolean() });
export const subscriptionInput = adminTarget.extend({
  subscriptionId: z.string().uuid().nullable(),
  periodEnd: z.string().datetime({ offset: true }),
  status: z.enum(["active", "expired", "cancelled"]),
});
export const contactInput = adminTarget.extend({ orderId: z.string().uuid() });
