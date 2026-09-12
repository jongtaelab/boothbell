"use client";

import { useOperationDialog } from "@/components/app/operation-dialog";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { Banner, Button, Card, Input, Label } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { closeBusinessDayAction } from "./actions";

type CloseSummary = { completedCount: number; transferTotal: number; cashTotal: number; cancelledCount: number; pendingRefund: number };

export function CloseForm({ openingCash, cashSales, cashRefunds, pendingCount, preparingCount, summary, readOnly }: { openingCash: number; cashSales: number; cashRefunds: number; pendingCount: number; preparingCount: number; summary: CloseSummary; readOnly: boolean }) {
  const router = useRouter();
  const expected = openingCash + cashSales - cashRefunds;
  const [counted, setCounted] = useState(String(expected));
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const { confirmOperation, operationDialog } = useOperationDialog(readOnly || pending);
  const difference = useMemo(() => Number(counted || 0) - expected, [counted, expected]);
  const submit = async () => {
    if (preparingCount > 0) return toast.error(`조리 중 ${preparingCount}건을 먼저 완료하거나 취소해 주세요`);
    if (!await confirmOperation(`마감하면 키오스크에서 주문을 더 받을 수 없습니다.${pendingCount ? ` 결제 대기 ${pendingCount}건은 자동 취소됩니다.` : ""}`)) return;
    startTransition(async () => { const result = await closeBusinessDayAction({ countedCash: counted, cashNote: note }); if (!result.ok) toast.error(result.error); else { toast.success(`마감했습니다 · 차액 ${formatWon(result.difference)}`); router.refresh(); } });
  };
  return <div className="space-y-5">
    {operationDialog}
    {preparingCount > 0 && <Banner tone="danger"><AlertTriangle className="mr-2 inline" size={18} />조리 중 {preparingCount}건을 완료 또는 취소한 뒤 마감해 주세요.</Banner>}
    <Card className="p-5"><h2 className="text-lg font-bold text-ink-900">1. 남은 주문 정리</h2><div className="mt-3 flex items-center justify-between rounded-md bg-ink-50 p-3"><span className="text-ink-700">결제 대기</span><strong className="tnum text-lg">{pendingCount}건</strong></div>{pendingCount > 0 && <p className="mt-2 text-sm text-ink-500">마감하면 사유 ‘마감 미결제’로 모두 취소됩니다. 입금 전이라 환불은 생기지 않아요.</p>}</Card>
    <Card className="p-5"><h2 className="text-lg font-bold text-ink-900">2. 오늘 정리</h2><div className="mt-4 grid grid-cols-2 gap-3"><SummaryCell label="완료" value={`${summary.completedCount}건`} /><SummaryCell label="계좌이체" value={formatWon(summary.transferTotal)} /><SummaryCell label="현금" value={formatWon(summary.cashTotal)} /><SummaryCell label="취소" value={`${summary.cancelledCount}건`} /></div>{summary.pendingRefund > 0 && <p className="mt-3 rounded-md bg-danger-bg p-3 text-sm font-semibold text-danger">직접 환불할 금액 {formatWon(summary.pendingRefund)}이 남아 있습니다.</p>}</Card>
    <Card className="p-5"><h2 className="text-lg font-bold text-ink-900">3. 현금 확인</h2><div className="mt-4 space-y-2 text-sm"><MoneyRow label="시작 현금" value={openingCash} /><MoneyRow label="현금 매출" value={cashSales} prefix="+" /><MoneyRow label="현금 환불" value={cashRefunds} prefix="−" /><div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-3 text-base"><strong>예상 시재</strong><strong className="tnum text-xl">{formatWon(expected)}</strong></div></div><div className="mt-5"><Label htmlFor="counted-cash">직접 센 현금</Label><Input id="counted-cash" type="number" min={0} step={100} inputMode="numeric" className="mt-2" value={counted} onChange={(event) => setCounted(event.target.value)} disabled={readOnly} /></div><div className="mt-3 flex items-center justify-between rounded-md bg-ink-50 p-3"><span>차액</span><strong className={`tnum text-lg ${difference ? "text-danger" : "text-ink-900"}`}>{difference > 0 ? "+" : ""}{formatWon(difference)}</strong></div><div className="mt-4"><Label htmlFor="cash-note">차액 메모 <span className="font-normal text-ink-500">선택</span></Label><textarea id="cash-note" rows={3} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} disabled={readOnly} className="mt-2 w-full rounded-md border border-ink-200 bg-white p-3 focus:border-brand-700 focus:outline-none disabled:bg-ink-50" /></div></Card>
    <Button type="button" variant="danger" size="lg" className="w-full" onClick={submit} disabled={readOnly || preparingCount > 0} loading={pending} loadingText="마감하는 중"><LockKeyhole size={19} /> 마감하기</Button>
  </div>;
}

function MoneyRow({ label, value, prefix }: { label: string; value: number; prefix?: string }) { return <div className="flex items-center justify-between text-ink-600"><span>{label}</span><span className="tnum">{prefix} {formatWon(value)}</span></div>; }
function SummaryCell({ label, value }: { label: string; value: string }) { return <div className="rounded-md bg-ink-50 p-3"><p className="text-sm text-ink-500">{label}</p><p className="tnum mt-1 font-bold text-ink-900">{value}</p></div>; }
