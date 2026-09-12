import { z } from "zod";

export const orderInputSchema = z
  .object({
    paymentMethod: z.enum(["transfer", "cash"]),
    idempotencyKey: z.string().uuid(),
    lines: z
      .array(
        z.object({
          menuItemId: z.string().uuid(),
          quantity: z.number().int().min(1).max(99),
          expectedPrice: z.number().int().min(0).max(100_000_000),
        }),
      )
      .min(1)
      .max(100),
  })
  .superRefine((value, context) => {
    if (
      new Set(value.lines.map((line) => line.menuItemId)).size !==
      value.lines.length
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "중복 메뉴가 있습니다",
        path: ["lines"],
      });
    if (value.lines.reduce((sum, line) => sum + line.quantity, 0) > 500)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "한 주문 수량이 너무 많습니다",
        path: ["lines"],
      });
  });
export type OrderInput = z.infer<typeof orderInputSchema>;
