/** B4. 부스 설정 — owner 전용. */
import { notFound } from "next/navigation";
import Link from "next/link";
import { Printer, Smartphone, UserRoundCog, UserX } from "lucide-react";
import { PageHeader, PageShell } from "@/components/app";
import { accountAccess, boothContext, requireOwner } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { booth } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { authorize } from "@/lib/policy";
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
        eyebrow="B4"
        title="부스 설정"
        description="손님에게 보일 정보와 주문 처리 방식을 정해요."
      />
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <SettingsLink
          href="/app/settings/payment-guide"
          icon={Printer}
          label="결제 안내 인쇄"
        />
        <SettingsLink href="/app/devices" icon={Smartphone} label="기기" />
        <SettingsLink href="/app/team" icon={UserRoundCog} label="팀원" />
        <SettingsLink href="/app/account" icon={UserX} label="내 계정" />
      </div>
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

function SettingsLink({
  href,
  icon: Icon,
  label,
}: {
  href: string;
  icon: typeof Smartphone;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border border-ink-200 bg-white text-sm font-semibold text-ink-700 hover:border-brand-700"
    >
      <Icon size={20} className="text-brand-700" />
      {label}
    </Link>
  );
}
