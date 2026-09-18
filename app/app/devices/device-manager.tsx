"use client";

import { useOperationDialog } from "@/components/app";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Monitor, Plus, Smartphone, Trash2 } from "lucide-react";
import QRCode from "react-qr-code";
import { toast } from "sonner";
import { Badge, Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { pairingQrUrl } from "@/lib/kiosk/pairing-url";
import { changeDeviceModeAction, createDeviceAction, revokeDeviceAction } from "./actions";

type Device = {
  id: string;
  name: string;
  mode: "order" | "display";
  pairingCode: string | null;
  pairingExpires: Date | null;
  pairedAt: Date | null;
  lastSeen: Date | null;
  createdAt: Date;
};

const MODE_LABEL = { order: "손님 주문", display: "주문 현황판" } as const;
type Capacity = {
  label: string;
  limits: { order: number; display: number };
  usage: { order: number; display: number };
};

export function DeviceManager({ devices, readOnly, pairUrl, capacity }: { devices: Device[]; readOnly: boolean; pairUrl: string; capacity: Capacity }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [pending, startTransition] = useTransition();
  const { confirmOperation, operationDialog } = useOperationDialog(readOnly || pending);
  const available = (mode: "order" | "display") => capacity.usage[mode] < capacity.limits[mode];
  const anyAvailable = available("order") || available("display");
  const defaultMode: "order" | "display" = available("order") ? "order" : "display";

  const changeMode = (id: string, mode: string) => startTransition(async () => {
    const result = await changeDeviceModeAction(id, mode);
    if (!result.ok) toast.error(result.error);
    else { toast.success("기기 용도를 바꾸었습니다"); router.refresh(); }
  });

  const revoke = async (device: Device) => {
    if (!await confirmOperation(`「${device.name}」 연결을 해제할까요? 이 기기는 즉시 사용할 수 없게 됩니다.`)) return;
    startTransition(async () => {
      const result = await revokeDeviceAction(device.id);
      if (!result.ok) toast.error(result.error);
      else { toast.success("기기 연결을 해제했습니다"); router.refresh(); }
    });
  };

  return (
    <>
      {operationDialog}
      <Card className="mb-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-sm font-semibold text-brand-700">{capacity.label}</p><h2 className="mt-1 text-lg font-bold text-ink-900">기기 사용량</h2></div>
          <div className="flex gap-3 text-sm"><Link href="/app/account/billing" className="font-semibold text-ink-600 underline">내 이용권</Link><Link href="/plans" className="font-semibold text-brand-700 underline">플랜 보기</Link></div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {(["order", "display"] as const).map((mode) => {
            const used = capacity.usage[mode];
            const limit = capacity.limits[mode];
            const remaining = limit - used;
            return (
              <div key={mode} className="rounded-lg border border-ink-200 bg-ink-50 p-4">
                <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold text-ink-700">{MODE_LABEL[mode]}</p><p className="tnum text-lg font-bold text-ink-900">{used} / {limit}대</p></div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-200" aria-hidden><div className={`h-full rounded-full ${remaining < 0 ? "bg-danger" : remaining === 0 ? "bg-warn" : "bg-brand-600"}`} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>
                <p className={`mt-2 text-xs font-medium ${remaining < 0 ? "text-danger" : "text-ink-600"}`}>{remaining < 0 ? `${Math.abs(remaining)}대 초과` : remaining === 0 ? "한도 도달" : `${remaining}대 더 연결 가능`}</p>
              </div>
            );
          })}
        </div>
      </Card>
      {devices.length > 0 && <div className="mb-4 flex justify-end"><Button type="button" onClick={() => setAdding(true)} disabled={readOnly || !anyAvailable} title={!anyAvailable ? "모든 기기 한도에 도달했습니다" : undefined}><Plus size={19} /> 기기 연결</Button></div>}
      {devices.length === 0 ? (
        <Card><EmptyState icon={Smartphone} title="연결된 기기가 없어요" description="손님 주문용 태블릿이나 주문 현황판을 연결해 주세요." action={<Button type="button" onClick={() => setAdding(true)} disabled={readOnly || !anyAvailable}>첫 기기 연결</Button>} /></Card>
      ) : (
        <div className="space-y-3" aria-busy={pending || undefined}>
          {devices.map((device) => {
            const waiting = Boolean(device.pairingCode && device.pairingExpires);
            return (
              <Card key={device.id} className="p-4">
                <div className="flex items-start gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-md bg-ink-50 text-brand-700">{device.mode === "order" ? <Smartphone size={22} /> : <Monitor size={22} />}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-ink-900">{device.name}</p><Badge tone={waiting ? "warn" : "neutral"}>{waiting ? "연결 대기" : "연결됨"}</Badge></div>
                    {waiting ? (
                      <div className="mt-3 rounded-md border border-warn-line bg-warn-bg p-4">
                        <p className="text-sm font-semibold text-ink-900">태블릿 카메라로 QR을 스캔하세요</p>
                        <p className="mt-1 text-xs text-warn">스캔하면 연결 코드까지 자동으로 입력됩니다 · 5분간 유효</p>
                        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
                          <div className="w-fit shrink-0 rounded-md bg-white p-2" role="img" aria-label={`${device.name} 기기 연결 QR 코드`}>
                            <QRCode value={pairingQrUrl(pairUrl, device.pairingCode!)} size={160} level="M" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-ink-600">QR을 쓸 수 없으면 아래 주소를 열고 코드를 입력하세요.</p>
                            <p className="mt-1 break-all text-sm font-semibold text-brand-700">{pairUrl}</p>
                            <p className="tnum mt-3 text-3xl font-bold tracking-[.16em] text-ink-900" aria-label={`연결 코드 ${device.pairingCode}`}>{device.pairingCode}</p>
                          </div>
                        </div>
                      </div>
                    ) : <p className="mt-1 text-sm text-ink-500">{device.lastSeen ? `마지막 접속 ${formatDate(device.lastSeen)}` : `연결 ${formatDate(device.pairedAt ?? device.createdAt)}`}</p>}
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-2 border-t border-ink-100 pt-3">
                  <Select value={device.mode} onValueChange={(mode) => changeMode(device.id, mode)} disabled={readOnly || pending}>
                    <SelectTrigger className="min-w-36"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="order" disabled={device.mode !== "order" && !available("order")}>{MODE_LABEL.order}</SelectItem><SelectItem value="display" disabled={device.mode !== "display" && !available("display")}>{MODE_LABEL.display}</SelectItem></SelectContent>
                  </Select>
                  <Button type="button" variant="ghost" className="ml-auto text-danger" onClick={() => revoke(device)} disabled={readOnly || pending}><Trash2 size={17} /> 연결 해제</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <AddDeviceDialog key={`${capacity.usage.order}:${capacity.usage.display}`} open={adding} onClose={() => setAdding(false)} pairUrl={pairUrl} capacity={capacity} defaultMode={defaultMode} />
    </>
  );
}

function AddDeviceDialog({ open, onClose, pairUrl, capacity, defaultMode }: { open: boolean; onClose: () => void; pairUrl: string; capacity: Capacity; defaultMode: "order" | "display" }) {
  const router = useRouter();
  const [mode, setMode] = useState<"order" | "display">(defaultMode);
  const [pending, startTransition] = useTransition();
  const canAdd = capacity.usage[mode] < capacity.limits[mode];
  const submit = async (data: FormData) => startTransition(async () => {
    const result = await createDeviceAction({ name: data.get("name"), mode });
    if (!result.ok) toast.error(result.error);
    else { toast.success("5분짜리 연결 코드를 만들었습니다"); onClose(); router.refresh(); }
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>기기 연결</DialogTitle><DialogDescription>구분하기 쉬운 이름과 이 기기에서 보여 줄 화면을 정해 주세요.</DialogDescription></DialogHeader>
        <form action={submit} className="space-y-4">
          <div className="space-y-2"><Label htmlFor="device-name">기기 이름</Label><Input id="device-name" name="name" placeholder="예: 입구 주문 태블릿" maxLength={40} required autoFocus /></div>
          <div className="space-y-2"><Label>기기 용도</Label><Select value={mode} onValueChange={(value) => setMode(value as "order" | "display")}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="order" disabled={capacity.usage.order >= capacity.limits.order}>손님 주문 · {capacity.usage.order}/{capacity.limits.order}대</SelectItem><SelectItem value="display" disabled={capacity.usage.display >= capacity.limits.display}>주문 현황판 · {capacity.usage.display}/{capacity.limits.display}대</SelectItem></SelectContent></Select></div>
          <p className="text-sm text-ink-600">{canAdd ? `${MODE_LABEL[mode]}은 ${capacity.limits[mode] - capacity.usage[mode]}대 더 연결할 수 있어요.` : `${MODE_LABEL[mode]} 한도에 도달했습니다.`}</p>
          <p className="rounded-md bg-ink-50 p-3 text-[13px] leading-relaxed text-ink-600">저장하면 6자리 코드가 나옵니다. 연결할 태블릿에서 <strong className="break-all">{pairUrl}</strong>을 열고 5분 안에 입력하세요.</p>
          <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>취소</Button><Button type="submit" loading={pending} loadingText="코드 만드는 중" disabled={!canAdd}>코드 만들기</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
