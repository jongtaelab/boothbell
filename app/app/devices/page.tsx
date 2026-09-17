/** B5. 기기 관리 — owner 전용. */
import { PageHeader, PageShell } from "@/components/app";
import { Banner, Card } from "@/components/ui";
import { accountAccess, boothContext, requireOwner } from "@/lib/auth";
import { booth, kiosk } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { smsDeliveryConfigured } from "@/lib/notify/config";
import { authorize } from "@/lib/policy";
import { DeviceManager } from "./device-manager";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { deviceLimitsFor, subscriptionContextForBooth } from "@/lib/subscription";

export const metadata: Metadata = { title: "기기 관리" };

export default async function Page() {
  const session = await requireOwner();
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "boothbell.com";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const pairUrl = `${protocol}://${host}/k/pair`;
  const data = await withBooth(boothContext(session), async (tx) => ({
    devices: await kiosk.listForAdmin(tx),
    settings: await booth.settings(tx),
    limitContext: await subscriptionContextForBooth(tx, session.boothId),
  }));
  const devices = data.devices.map((device) => ({
    ...device,
    pairingCode: device.pairingExpires && device.pairingExpires.getTime() > Date.now() ? device.pairingCode : null,
    pairingExpires: device.pairingExpires && device.pairingExpires.getTime() > Date.now() ? device.pairingExpires : null,
  }));
  const readOnly = !authorize(accountAccess(session), "device.manage").allowed;
  const policy = deviceLimitsFor(data.limitContext);
  const usage = {
    order: devices.filter((device) => device.mode === "order" && device.pairedAt).length,
    display: devices.filter((device) => device.mode === "display" && device.pairedAt).length,
  };
  const overLimit = usage.order > policy.limits.order || usage.display > policy.limits.display;
  return (
    <PageShell>
      <PageHeader title="기기 관리" description="손님 주문 태블릿과 주문 현황판을 연결하고 용도를 관리해요." />
      {readOnly && <Banner tone="warn" className="mb-4">현재 부스는 읽기 전용이라 기기 설정을 바꿀 수 없어요.</Banner>}
      {policy.warning && <Banner tone="warn" className="mb-4">{policy.warning}</Banner>}
      {overLimit && <Banner tone="warn" className="mb-4">현재 연결 수가 이용권 한도를 넘었습니다. 기존 기기는 계속 쓸 수 있지만, 한도 안으로 줄일 때까지 새 연결과 해당 용도로의 변경은 제한됩니다.</Banner>}
      <DeviceManager devices={devices} readOnly={readOnly} pairUrl={pairUrl} capacity={{ label: policy.label, limits: policy.limits, usage }} />
      <Card className="mt-6 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-ink-900">문자 알림</h2><p className="mt-1 text-sm text-ink-600">{smsDeliveryConfigured() ? (data.settings?.notifyEnabled ? "사용 중입니다." : "기본 설정에서 꺼져 있습니다.") : "현재 준비 중이며 주문과 호출 화면에는 영향이 없습니다."}</p></div><span className="rounded-full bg-ink-50 px-3 py-1 text-sm font-bold text-ink-600">{smsDeliveryConfigured() ? "사용 가능" : "준비 중"}</span></div>{smsDeliveryConfigured() && <p className="mt-4 text-sm leading-relaxed text-ink-600">하루 최대 {data.settings?.notifyDailyLimit ?? 100}건 · 전화번호는 영업 마감 후 7일에 삭제됩니다.</p>}</Card>
    </PageShell>
  );
}
