"use client";

import { useState, useTransition } from "react";
import { Badge, Banner, Button, Card, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import { useOperationDialog } from "@/components/app";
import { formatDate, formatWon } from "@/lib/format";
import { STATUS_LABEL, PAYMENT_METHOD_LABEL } from "@/lib/order-status";
import { readBoothAction, changeBoothAction, revealContactAction, type BoothDetail } from "./actions";

export function BoothManager({boothId}:{boothId:string}) {
  const [reason,setReason]=useState("");
  const [data,setData]=useState<BoothDetail>();
  const [error,setError]=useState<string>();
  const [notice,setNotice]=useState<string>();
  const [contact,setContact]=useState<{id:string;phone:string}>();
  const [pending,startTransition]=useTransition();
  const {confirmOperation,operationDialog}=useOperationDialog(pending);
  const validReason=reason.trim().length>=3 && reason.trim().length<=300;
  async function refresh() {
    setContact(undefined);
    const result=await readBoothAction({boothId,reason});
    setData(result.ok ? result.data : undefined); setError(result.ok ? undefined : result.error);
    return result.ok;
  }
  async function mutate(kind:"state"|"subscription",extra:Record<string,unknown>) {
    if (!validReason) {setError("사유를 3자 이상 300자 이하로 적어 주세요.");return;}
    if (!await confirmOperation(kind==="state" ? (extra.suspend ? "이 부스의 운영을 정지할까요?" : "정지 전 상태로 복원할까요? 이전 상태 기록이 없으면 준비 상태로 복원합니다.") : "서비스 이용권 상태와 종료 시간을 수동 조정할까요?")) return;
    startTransition(async()=>{
      setError(undefined);setNotice(undefined);setContact(undefined);
      const result=await changeBoothAction(kind,{boothId,reason,...extra});
      if (!result.ok) {setError(result.error);return;}
      const refreshed=await refresh();
      setNotice(refreshed ? "변경과 감사 기록을 저장했습니다." : "변경은 저장했습니다. 최신 정보 조회를 다시 시도해 주세요.");
    });
  }
  function reveal(id:string) {
    startTransition(async()=>{
      setContact(undefined);setError(undefined);
      const result=await revealContactAction({boothId,orderId:id,reason});
      if (result.ok) setContact({id,phone:result.phone}); else setError(result.error);
    });
  }
  return <div className="space-y-6">
    <Card className="p-5"><form className="space-y-3" onSubmit={event=>{event.preventDefault();startTransition(async()=>{setNotice(undefined);await refresh();});}}>
      <Label htmlFor="admin-reason">조회·변경 사유</Label>
      <Input id="admin-reason" value={reason} minLength={3} maxLength={300} required disabled={pending} onChange={event=>{setReason(event.target.value);setContact(undefined);}} aria-describedby="reason-help"/>
      <p id="reason-help" className="text-sm text-ink-600">지원 요청과 조치 목적을 적어 주세요. 조회·변경마다 대상과 사유를 기록합니다. 전화번호·계좌번호는 사유에 적지 마세요.</p>
      <Button type="submit" loading={pending} disabled={!validReason}>사유 기록 후 상세 조회</Button>
    </form></Card>
    {error && <Banner tone="danger">{error}</Banner>}
    {notice && <Banner tone="info">{notice}</Banner>}
    {data && <>
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-2xl font-bold">{data.info.name}</h2><Badge>{data.info.status}</Badge></div>
      <p className="text-sm text-ink-600">생성 {formatDate(data.info.createdAt)} · 계좌 {data.info.bankName ?? "—"} {data.info.maskedAccount}</p>
      <p className="text-sm text-ink-600">소속 {data.info.eventKind === "school"
        ? <>학교 축제 · {data.info.schoolName}{data.info.schoolCode ? ` (${data.info.schoolCode})` : " · 목록에 없어 직접 입력"}{data.info.department ? ` · ${data.info.department}` : ""}</>
        : data.info.eventKind === "other" ? <>그 밖의 행사{data.info.eventName ? ` · ${data.info.eventName}` : ""}</> : "미입력 (학교 선택 기능 이전 가입)"}</p>
      <Card className="space-y-3 p-5"><h3 className="font-bold">부스 운영 상태</h3><Button type="button" disabled={pending || !validReason || data.info.status==="deleting"} onClick={()=>mutate("state",{suspend:data.info.status!=="suspended"})}>{data.info.status==="suspended" ? "정지 해제" : "부스 정지"}</Button></Card>
      <div className="grid gap-5 md:grid-cols-2">
        <Card className="space-y-3 p-5"><h3 className="font-bold">계정</h3>{data.accounts.map(account=><div key={account.id}><p>{account.name} · {account.role}</p><p className="text-sm text-ink-600">{account.maskedEmail} · {formatDate(account.lastLoginAt)}</p></div>)}</Card>
        <Card className="space-y-3 p-5"><h3 className="font-bold">기기</h3>{data.kiosks.map(kiosk=><div key={kiosk.id}><p>{kiosk.name} · {kiosk.mode}</p><p className="text-sm text-ink-600">{formatDate(kiosk.lastSeen)} {kiosk.revokedAt ? "· 해제됨" : ""}</p></div>)}</Card>
      </div>
      <Card className="space-y-4 p-5"><h3 className="font-bold">서비스 이용권 수동 조정</h3>
        <p className="text-sm text-ink-600">현재 최신 이용권의 상태·기간을 조정합니다. 이용권이 없으면 수동 지원 이용권을 만듭니다. 결제 취소나 환불은 실행되지 않습니다. 기존 결제 연동 이용권은 이후 결제 이벤트에 따라 다시 갱신될 수 있습니다.</p>
        {data.subscriptions.map(sub=><p key={sub.id} className="text-sm">{sub.plan} · {sub.status} · {formatDate(sub.periodStart)} ~ {formatDate(sub.periodEnd)} · {sub.provider}</p>)}
        <form key={data.subscriptions[0]?.periodEnd?.toISOString() ?? "new"} className="flex flex-wrap items-end gap-3" onSubmit={event=>{
          event.preventDefault(); const fields=new FormData(event.currentTarget);const raw=String(fields.get("periodEnd"));
          const end=new Date(`${raw}+09:00`);if (!Number.isFinite(end.getTime())) {setError("종료 일시를 확인해 주세요.");return;}
          void mutate("subscription",{subscriptionId:data.subscriptions[0]?.id ?? null,periodEnd:end.toISOString(),status:String(fields.get("status"))});
        }}>
          <div><Label htmlFor="sub-end">종료 일시 (한국 시간)</Label><Input id="sub-end" name="periodEnd" type="datetime-local" required disabled={pending}/></div>
          <div className="space-y-2"><Label htmlFor="sub-state">상태</Label><Select name="status" defaultValue="active" disabled={pending}><SelectTrigger id="sub-state" className="min-w-48"><SelectValue /></SelectTrigger><SelectContent position="popper" align="start" sideOffset={6}><SelectItem value="active">사용 가능</SelectItem><SelectItem value="expired">만료</SelectItem><SelectItem value="cancelled">갱신 취소 · 남은 기간 유효</SelectItem></SelectContent></Select></div>
          <Button type="submit" disabled={pending || !validReason || data.info.status==="deleting"}>수동 조정</Button>
        </form>
      </Card>
      <Card className="overflow-hidden p-0"><h3 className="p-4 font-bold">최근 주문 100건</h3><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr>{["번호","상태","결제","금액","메뉴","연락처","접수"].map(label=><th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>{data.orders.map(order=><tr key={order.id} className="border-t">
        <td className="p-3">{order.queueNumber}</td><td className="p-3">{STATUS_LABEL[order.status]}</td><td className="p-3">{PAYMENT_METHOD_LABEL[order.paymentMethod]}</td><td className="p-3">{formatWon(order.totalAmount)}</td><td className="p-3">{data.items.filter(item=>item.orderId===order.id).map(item=>`${item.name} ${item.quantity}`).join(", ")}</td>
        <td className="p-3">{contact?.id===order.id ? <div><span>{contact.phone}</span><Button type="button" variant="ghost" onClick={()=>setContact(undefined)}>숨기기</Button></div> : <div>{order.maskedPhone}{order.hasContact && <Button type="button" variant="ghost" disabled={pending || !validReason} onClick={()=>reveal(order.id)}>사유 기록 후 조회</Button>}</div>}</td><td className="p-3">{formatDate(order.createdAt)}</td>
      </tr>)}</tbody></table></div></Card>
    </>}
    {operationDialog}
  </div>;
}
