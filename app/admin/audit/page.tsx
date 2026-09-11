/** S3. append-only 감사 로그 조회. */
import { redirect } from "next/navigation";
import { Card, Input } from "@/components/ui";
import { adminData, adminRead } from "@/lib/admin";
import { formatDate, formatTime } from "@/lib/format";

export default async function Page({ searchParams }: { searchParams: Promise<{ action?: string }> }) {
  const query = await searchParams;
  const data = await adminRead("감사 로그 조회", (tx) => adminData.audit(tx, query.action?.trim() || undefined));
  if (!data) redirect("/admin/login");
  return (
    <main className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6"><p className="text-xs font-bold text-brand-700">S3</p><h1 className="mt-1 text-3xl font-black text-ink-900">감사 로그</h1><p className="mt-2 text-sm text-ink-600">수정·삭제할 수 없는 최근 기록 200건입니다. 이 화면을 연 조회도 기록됩니다.</p><form className="mt-5 flex gap-3"><Input name="action" placeholder="동작 이름 정확히 검색" defaultValue={query.action} /><button className="h-12 rounded-md bg-brand-700 px-5 font-semibold text-white">조회</button></form><Card className="mt-5 overflow-hidden p-0"><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-sm"><thead className="bg-ink-50 text-left text-ink-600"><tr><th className="p-3">시각</th><th className="p-3">행위자</th><th className="p-3">부스</th><th className="p-3">동작</th><th className="p-3">대상</th><th className="p-3">사유</th><th className="p-3">IP</th></tr></thead><tbody className="divide-y divide-ink-100">{data.map((log) => <tr key={log.id}><td className="whitespace-nowrap p-3">{formatDate(log.createdAt)} {formatTime(log.createdAt)}</td><td className="p-3">{log.actorType}</td><td className="tnum p-3">{log.boothId?.slice(0, 8) ?? "—"}</td><td className="p-3 font-semibold">{log.action}</td><td className="p-3">{log.targetType ?? "—"} {log.targetId?.slice(0, 8) ?? ""}</td><td className="max-w-xs p-3">{log.reason ?? "—"}</td><td className="p-3">{log.ip ?? "—"}</td></tr>)}</tbody></table></div></Card>
    </main>
  );
}
