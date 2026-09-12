"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { clientMeta, requireOwner } from "@/lib/auth";
import * as boothDomain from "@/lib/domain/booth";
import { actionError } from "@/lib/action-error";

export type SettingsState = { ok?: boolean; error?: string };

const schema = z.object({
  name: z.string().trim().min(1, "부스 이름을 적어 주세요").max(40, "부스 이름은 40자까지 적을 수 있어요"),
  accountHolder: z.string().trim().min(1, "예금주를 적어 주세요").max(40, "예금주는 40자까지 적을 수 있어요"),
  bankName: z.string().trim().min(1, "은행 이름을 적어 주세요").max(30, "은행 이름은 30자까지 적을 수 있어요"),
  accountNumber: z.string().trim().min(6, "계좌번호를 확인해 주세요").max(50, "계좌번호가 너무 길어요").regex(/^[0-9 -]+$/, "계좌번호에는 숫자와 구분 기호만 입력해 주세요"),
  orderSteps: z.coerce.number().int().refine((value) => value === 1 || value === 2 || value === 3, "처리 단계를 다시 골라 주세요"),
  listMode: z.enum(["scroll", "pages"]),
  pageSize: z.coerce.number().int().refine((value) => [10, 20, 50].includes(value), "한 페이지 주문 수를 다시 골라 주세요"),
  notifyEnabled: z.boolean(),
});

const text = (data: FormData, key: string) => {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
};

export async function saveSettingsAction(_: SettingsState, data: FormData): Promise<SettingsState> {
  const session = await requireOwner();
  if (session.boothStatus !== "setup" && session.boothStatus !== "active") {
    return { error: "지금은 설정을 바꿀 수 없습니다" };
  }
  const parsed = schema.safeParse({
    name: text(data, "name"),
    accountHolder: text(data, "accountHolder"),
    bankName: text(data, "bankName"),
    accountNumber: text(data, "accountNumber"),
    orderSteps: text(data, "orderSteps"),
    listMode: text(data, "listMode"),
    pageSize: text(data, "pageSize"),
    notifyEnabled: data.get("notifyEnabled") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "입력값을 다시 확인해 주세요" };

  const value = parsed.data;
  try {
    await boothDomain.saveBoothSettings(session, {
      ...value,
      orderSteps: value.orderSteps as 1 | 2 | 3,
    }, await clientMeta());
    revalidatePath("/app", "layout");
    return { ok: true };
  } catch (error) {
    return { error: actionError(error, "설정을 저장하지 못했습니다") };
  }
}
