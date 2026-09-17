/** S1. 슈퍼어드민 부스 목록. 목록에는 매출을 표시하지 않는다. */
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import { adminData, adminRead } from "@/lib/admin";
import { formatDate } from "@/lib/format";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "부스 목록" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const query = await searchParams;
  const data = await adminRead("부스 운영 현황 대시보드 조회", adminData.dashboard);
  if (!data) redirect("/admin/login");
  const billing = await adminRead("결제 감시 요약 조회", adminData.billingHealth);
  const needsAttention = billing ? billing.conflicts + billing.pending + billing.unprocessed + billing.unmatched + billing.failedMails : 0;
  const webhookStale = billing?.webhookStale ?? false;
  const unlistedSchools = await adminRead("목록에 없는 학교 수 조회", adminData.unlistedSchools, { type: "school_list" });
  const q = query.q?.trim().toLowerCase() ?? "";
  const rows = data.filter((row) => (!q || row.name.toLowerCase().includes(q)) && (!query.status || query.status === "all" || row.status === query.status));
  return (
    <main className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6"><p className="text-xs font-bold text-brand-700">S1</p><h1 className="mt-1 text-3xl font-black text-ink-900">부스 목록</h1><div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3"><Metric label="전체 부스" value={data.length} /><Metric label="활성 부스" value={data.filter((row) => row.status === "active").length} /><Metric label="오늘 주문" value={data.reduce((sum, row) => sum + row.todayOrders, 0)} /></div>{billing && (needsAttention > 0 || webhookStale) && (
        <Card className="mt-6 border-warn bg-warn-bg p-4">
          <p className="font-bold text-ink-900">결제 확인이 필요합니다</p>
          <p className="mt-1 text-sm text-ink-700">
            금액·상품 불일치 {billing.conflicts}건 · 30분 넘게 확인 중 {billing.pending}건 ·
            처리 대기 웹훅 {billing.unprocessed}건 · 결제 미연결(30일) {billing.unmatched}건 · 메일 실패 {billing.failedMails}건
            {webhookStale && " · 마지막 웹훅 수신 24시간 경과"}
          </p>
          <p className="mt-2 text-sm text-ink-600">
            이용권을 손으로 열기 전에 그로블 판매 관리에서 실제 거래를 먼저 확인하세요. → 10-operations.md §12
          </p>
        </Card>
      )}
      {unlistedSchools && unlistedSchools.length > 0 && (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 border-brand-200 bg-brand-50 p-4">
          <p className="text-sm text-ink-800"><b>목록에 없는 학교 {unlistedSchools.length}곳</b>이 가입 때 직접 입력됐습니다 (부스 {unlistedSchools.reduce((sum, g) => sum + g.boothCount, 0)}곳).</p>
          <Link href="/admin/schools" className="text-sm font-bold text-brand-700">확인하기 →</Link>
        </Card>
      )}
      <form className="mt-6 grid gap-3 rounded-xl border border-ink-100 bg-white p-4 sm:grid-cols-[1fr_180px_auto]"><Input name="q" placeholder="부스명 검색" defaultValue={query.q} /><Select name="status" defaultValue={query.status ?? "all"}><SelectTrigger aria-label="부스 상태" className="w-full"><SelectValue /></SelectTrigger><SelectContent position="popper" align="start" sideOffset={6}><SelectItem value="all">모든 상태</SelectItem><SelectItem value="active">활성</SelectItem><SelectItem value="setup">설정 중</SelectItem><SelectItem value="closed">닫힘</SelectItem><SelectItem value="suspended">정지</SelectItem><SelectItem value="deleting">탈퇴 처리</SelectItem></SelectContent></Select><button className="h-12 rounded-xl bg-brand-700 px-5 font-semibold text-white">조회</button></form><Card className="mt-5 overflow-hidden p-0"><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm"><thead className="bg-ink-50 text-left text-ink-600"><tr><th className="p-3">부스</th><th className="p-3">상태</th><th className="p-3">구독</th><th className="p-3">오늘 주문</th><th className="p-3">기기</th><th className="p-3">생성</th></tr></thead><tbody className="divide-y divide-ink-100">{rows.map((row) => <tr key={row.id}><td className="p-3"><Link href={`/admin/booth/${row.id}`} className="font-bold text-brand-700">{row.name}</Link></td><td className="p-3"><Badge>{row.status}</Badge></td><td className="p-3">{row.subscription?.status ?? "없음"}</td><td className="tnum p-3">{row.todayOrders}</td><td className="tnum p-3">{row.devices}</td><td className="p-3">{formatDate(row.createdAt)}</td></tr>)}</tbody></table></div></Card>
    </main>
  );
}
function Metric({ label, value }: { label: string; value: number }) { return <Card className="p-4"><p className="text-sm text-ink-500">{label}</p><p className="tnum mt-1 text-2xl font-black text-ink-900">{value}</p></Card>; }
