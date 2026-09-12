import { z } from "zod";
export const adminReason = z.string().trim().min(3,"사유를 3자 이상 적어 주세요.").max(300,"사유는 300자까지 적어 주세요.");
export const adminTarget = z.object({ boothId: z.string().uuid(), reason: adminReason });
export const boothStateInput = adminTarget.extend({ suspend: z.boolean() });
export const subscriptionInput = adminTarget.extend({ subscriptionId: z.string().uuid().nullable(), periodEnd: z.string().datetime({ offset:true }), status: z.enum(["active","expired","cancelled"]) });
export const contactInput = adminTarget.extend({ orderId: z.string().uuid() });
