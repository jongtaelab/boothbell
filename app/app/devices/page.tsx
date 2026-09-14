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

export const metadata: Metadata = { title: "기기 관리" };

export default async function Page() {
  const session = await requireOwner();
  const data = await withBooth(boothContext(session), async (tx) => ({ devices: await kiosk.listForAdmin(tx), settings: await booth.settings(tx) }));
  const devices = data.devices.map((device) => ({
    ...device,
    pairingCode: device.pairingExpires && device.pairingExpires.getTime() > Date.now() ? device.pairingCode : null,
    pairingExpires: device.pairingExpires && device.pairingExpires.getTime() > Date.now() ? device.pairingExpires : null,
  }));
  const readOnly = !authorize(accountAccess(session), "device.manage").allowed;
  return (
    <PageShell>
      <PageHeader eyebrow="B5" title="기기 관리" description="손님 주문 태블릿과 주문 현황판을 연결하고 용도를 관리해요." />
      {readOnly && <Banner tone="warn" className="mb-4">현재 부스는 읽기 전용이라 기기 설정을 바꿀 수 없어요.</Banner>}
      <DeviceManager devices={devices} readOnly={readOnly} />
      <Card className="mt-6 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-ink-900">문자 알림</h2><p className="mt-1 text-sm text-ink-600">{data.settings?.notifyEnabled ? "부스 설정에서 사용으로 선택했습니다." : "부스 설정에서 꺼져 있습니다."}</p></div><span className={`rounded-full px-3 py-1 text-sm font-bold ${smsDeliveryConfigured() ? "bg-brand-50 text-brand-700" : "bg-ink-50 text-ink-600"}`}>{smsDeliveryConfigured() ? "발송 사용 가능" : "발송 연동 준비 중"}</span></div><p className="mt-4 text-sm leading-relaxed text-ink-600">하루 최대 {data.settings?.notifyDailyLimit ?? 100}건 · 한도를 다 써도 주문과 호출 화면은 계속 동작합니다. 전화번호는 영업 마감 후 7일에 삭제됩니다.</p>{!smsDeliveryConfigured() && <p className="mt-3 rounded-md bg-ink-50 p-3 text-sm text-ink-500">알리고 발신 계정·사전승인·실제 발송 작업을 모두 연결하기 전에는 전화번호를 받지 않고 문자를 보내지 않습니다.</p>}</Card>
    </PageShell>
  );
}
