/** B4. 부스 설정 — owner 전용. */
import { notFound } from "next/navigation";
import { PageHeader, PageShell } from "@/components/app";
import { accountAccess, boothContext, requireOwner } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { booth } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { authorize, isSharedReviewBooth, SHARED_REVIEW_REASON } from "@/lib/policy";
import { Banner } from "@/components/ui";
import { SettingsForm } from "./settings-form";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "부스 설정" };

export default async function Page() {
  const session = await requireOwner();
  const settings = await withBooth(boothContext(session), (tx) =>
    booth.settings(tx),
  );
  if (!settings) notFound();
  let accountNumber = "";
  if (settings.accountNumberEnc)
    accountNumber = decrypt(settings.accountNumberEnc);
  return (
    <PageShell>
      <PageHeader
        title="부스 설정"
        description="손님에게 보일 정보와 주문 처리 방식을 정해요."
      />
      {isSharedReviewBooth(session.boothId) && (
        <Banner tone="warn" className="mb-4">{SHARED_REVIEW_REASON} 화면 구성은 그대로 둘러볼 수 있어요.</Banner>
      )}
      <SettingsForm
        readOnly={
          !authorize(accountAccess(session), "booth.settings.write").allowed
        }
        values={{
          name: settings.name,
          accountHolder: settings.accountHolder ?? "",
          bankName: settings.bankName ?? "",
          accountNumber,
          orderSteps: settings.orderSteps,
          listMode: settings.listMode,
          pageSize: settings.pageSize,
          notifyEnabled: settings.notifyEnabled,
          qrImageUrl: settings.qrImageUrl,
        }}
      />
    </PageShell>
  );
}
