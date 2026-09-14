import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Input, Label, Button } from "@/components/ui";
import { adminData, adminRead, requireAdmin } from "@/lib/admin";
import { auditQuery, type AuditQuery } from "@/lib/audit/query";
import { safeAuditPayload, type AuditPayload } from "@/lib/audit/events";
import { formatDate, formatTime } from "@/lib/format";
import type { Metadata } from "next";

function Changes({ value }: { value: unknown }) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return <span>—</span>;
  return <dl className="space-y-1 text-xs">{Object.entries(value).map(([key, raw]) => {
    try {
      const safe = safeAuditPayload({ [key]: raw } as AuditPayload)?.[key];
      return <div key={key}><dt className="font-semibold">{key}</dt><dd className="break-all whitespace-pre-wrap">{Array.isArray(safe) ? safe.join(" → ") : String(safe ?? "—")}</dd></div>;
    } catch { return <div key={key}>민감하거나 지원하지 않는 값 숨김</div>; }
  })}</dl>;
}

export const metadata: Metadata = { title: "감사 로그" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!await requireAdmin()) redirect("/admin/login");
  const parsed = auditQuery.safeParse(await searchParams);
  const query: AuditQuery = parsed.success ? { ...parsed.data, at: parsed.data.at ?? new Date().toISOString() } : { page: 1 };
  const data = parsed.success ? await adminRead("감사 로그 조회", (tx) => adminData.audit(tx, query)) : null;
  const pageLink = (page: number) => {
    const params = new URLSearchParams();
    for (const key of ["action", "boothId", "from", "to", "at"] as const) if (query[key]) params.set(key, query[key]!);
    params.set("page", String(page));
    return `/admin/audit?${params}`;
  };
  return <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6">
    <h1 className="text-3xl font-black text-ink-900">감사 로그</h1>
    <p className="mt-2 text-sm text-ink-600">수정·삭제할 수 없는 운영 기록입니다. 날짜는 한국 시간 기준이며 한 페이지에 50건씩 표시합니다.</p>
    <form className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div><Label htmlFor="action">동작명</Label><Input id="action" name="action" placeholder="menu.updated" defaultValue={query.action} /></div>
      <div><Label htmlFor="boothId">부스 ID</Label><Input id="boothId" name="boothId" defaultValue={query.boothId} /></div>
      <div><Label htmlFor="from">시작일</Label><Input id="from" name="from" type="date" defaultValue={query.from} /></div>
      <div><Label htmlFor="to">종료일</Label><Input id="to" name="to" type="date" defaultValue={query.to} /></div>
      <Button type="submit" className="self-end">조회</Button>
    </form>
    {!parsed.success && <p role="alert" className="mt-4 text-danger">검색 조건을 확인해 주세요. 날짜·부스 ID·동작명·페이지가 올바르지 않습니다.</p>}
    {data && <><Card className="mt-5 overflow-hidden p-0"><div className="overflow-x-auto"><table className="w-full min-w-[1200px] text-sm">
      <thead className="bg-ink-50 text-left"><tr>{["시각", "행위자", "부스", "동작·대상", "변경 전", "변경 후", "사유·IP"].map((label) => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
      <tbody className="divide-y divide-ink-100">{data.rows.map((log) => <tr key={log.id} className="align-top">
        <td className="whitespace-nowrap p-3">{formatDate(log.createdAt)} {formatTime(log.createdAt)}</td>
        <td className="max-w-40 break-all p-3">{log.actorType}<br /><span className="text-xs">{log.actorId ?? "—"}</span></td>
        <td className="max-w-40 break-all p-3 text-xs">{log.boothId ?? "—"}</td>
        <td className="max-w-48 break-all p-3">{log.action}<br /><span className="text-xs">{log.targetType} {log.targetId}</span></td>
        <td className="max-w-60 p-3"><Changes value={log.before} /></td><td className="max-w-60 p-3"><Changes value={log.after} /></td>
        <td className="max-w-60 break-words p-3">{log.reason ?? "—"}<br /><span className="text-xs">{log.ip ?? "—"}</span></td>
      </tr>)}{!data.rows.length && <tr><td colSpan={7} className="p-8 text-center text-ink-500">검색 조건에 맞는 기록이 없습니다.</td></tr>}</tbody>
    </table></div></Card>
    <nav aria-label="감사 로그 페이지" className="mt-4 flex items-center justify-between">
      {query.page > 1 ? <Link href={pageLink(query.page - 1)} className="p-3">이전</Link> : <span />}
      <span>{query.page}페이지</span>{data.hasNext && query.page < 10000 ? <Link href={pageLink(query.page + 1)} className="p-3">다음</Link> : <span />}
    </nav></>}
  </main>;
}
