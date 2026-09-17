"use client";

import { useOperationDialog } from "@/components/app";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Monitor, Plus, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import { formatDate } from "@/lib/format";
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

export function DeviceManager({ devices, readOnly, pairUrl }: { devices: Device[]; readOnly: boolean; pairUrl: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [pending, startTransition] = useTransition();
  const { confirmOperation, operationDialog } = useOperationDialog(readOnly || pending);

  const changeMode = (id: string, mode: string) => startTransition(async () => {
    const result = await changeDeviceModeAction(id, mode);
    if (!result.ok) toast.error(result.error);
    else { toast.success("기기 용도를 바꿨습니다"); router.refresh(); }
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
      {devices.length > 0 && <div className="mb-4 flex justify-end"><Button type="button" onClick={() => setAdding(true)} disabled={readOnly}><Plus size={19} /> 기기 연결</Button></div>}
      {devices.length === 0 ? (
        <Card><EmptyState icon={Smartphone} title="연결된 기기가 없어요" description="손님 주문용 태블릿이나 주문 현황판을 연결해 주세요." action={<Button type="button" onClick={() => setAdding(true)} disabled={readOnly}>첫 기기 연결</Button>} /></Card>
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
                      <div className="mt-3 rounded-md border border-warn-line bg-warn-bg p-3">
                        <p className="text-xs font-semibold text-warn">태블릿에서 입력할 6자리 코드 · 5분간 유효</p>
                        <p className="tnum mt-1 text-3xl font-bold tracking-[.16em] text-ink-900" aria-label={`연결 코드 ${device.pairingCode}`}>{device.pairingCode}</p>
                      </div>
                    ) : <p className="mt-1 text-sm text-ink-500">{device.lastSeen ? `마지막 접속 ${formatDate(device.lastSeen)}` : `연결 ${formatDate(device.pairedAt ?? device.createdAt)}`}</p>}
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-2 border-t border-ink-100 pt-3">
                  <Select value={device.mode} onValueChange={(mode) => changeMode(device.id, mode)} disabled={readOnly || pending}>
                    <SelectTrigger className="min-w-36"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="order">{MODE_LABEL.order}</SelectItem><SelectItem value="display">{MODE_LABEL.display}</SelectItem></SelectContent>
                  </Select>
                  <Button type="button" variant="ghost" className="ml-auto text-danger" onClick={() => revoke(device)} disabled={readOnly || pending}><Trash2 size={17} /> 연결 해제</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <AddDeviceDialog open={adding} onClose={() => setAdding(false)} pairUrl={pairUrl} />
    </>
  );
}

function AddDeviceDialog({ open, onClose, pairUrl }: { open: boolean; onClose: () => void; pairUrl: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"order" | "display">("order");
  const [pending, startTransition] = useTransition();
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
          <div className="space-y-2"><Label>기기 용도</Label><Select value={mode} onValueChange={(value) => setMode(value as "order" | "display")}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="order">손님 주문</SelectItem><SelectItem value="display">주문 현황판</SelectItem></SelectContent></Select></div>
          <p className="rounded-md bg-ink-50 p-3 text-[13px] leading-relaxed text-ink-600">저장하면 6자리 코드가 나옵니다. 연결할 태블릿에서 <strong className="break-all">{pairUrl}</strong>을 열고 5분 안에 입력하세요.</p>
          <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>취소</Button><Button type="submit" loading={pending} loadingText="코드 만드는 중">코드 만들기</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
