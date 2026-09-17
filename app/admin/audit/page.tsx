import Link from "next/link";
import { redirect } from "next/navigation";
import { Button, Card, Input, Label } from "@/components/ui";
import { adminData, adminRead, requireAdmin } from "@/lib/admin";
import {
  actorTypeLabel,
  auditActionLabel,
  auditFieldLabel,
  boothStatusLabel,
  kioskModeLabel,
  subscriptionStatusLabel,
  targetTypeLabel,
} from "@/lib/admin/labels";
import { auditQuery, type AuditQuery } from "@/lib/audit/query";
import { safeAuditPayload, type AuditPayload } from "@/lib/audit/events";
import { formatDate, formatTime } from "@/lib/format";
import { AdminPageShell } from "../_components/admin-page-shell";
import type { Metadata } from "next";

function translatedValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (key === "status" && typeof value === "string") {
    const translated = boothStatusLabel(value);
    if (!translated.startsWith("알 수 없음")) return translated;
    return subscriptionStatusLabel(value);
  }
  if ((key === "mode" || key === "kioskMode") && typeof value === "string") return kioskModeLabel(value);
  if (typeof value === "boolean") return value ? "예" : "아니요";
  return String(value);
}

function Changes({ value }: { value: unknown }) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return <span>—</span>;
  return (
    <dl className="space-y-2 text-xs">
      {Object.entries(value).map(([key, raw]) => {
        try {
          const safe = safeAuditPayload({ [key]: raw } as AuditPayload)?.[key];
          const values = Array.isArray(safe)
            ? safe.map((item) => translatedValue(key, item)).join(" → ")
            : translatedValue(key, safe);
          return (
            <div key={key}>
              <dt className="font-semibold text-ink-700">{auditFieldLabel(key)}</dt>
              <dd className="break-all whitespace-pre-wrap text-ink-600">{values}</dd>
            </div>
          );
        } catch {
          return <div key={key}>민감하거나 지원하지 않는 값 숨김</div>;
        }
      })}
    </dl>
  );
}

export const metadata: Metadata = { title: "변경 기록" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await requireAdmin())) redirect("/admin/login");
  const parsed = auditQuery.safeParse(await searchParams);
  const query: AuditQuery = parsed.success
    ? { ...parsed.data, at: parsed.data.at ?? new Date().toISOString() }
    : { page: 1 };
  const data = parsed.success ? await adminRead("관리자 변경 기록 조회", (tx) => adminData.audit(tx, query)) : null;
  const pageLink = (page: number) => {
    const params = new URLSearchParams();
    for (const key of ["action", "boothId", "from", "to", "at"] as const) if (query[key]) params.set(key, query[key]!);
    params.set("page", String(page));
    return `/admin/audit?${params}`;
  };
  return (
    <AdminPageShell
      eyebrow="보안·감사"
      title="변경 기록"
      description="누가 무엇을 조회하거나 변경했는지 확인하는 수정·삭제 불가 기록입니다. 기본 내용은 한국어로, 원본 코드는 기술 정보에서 확인합니다."
    >
      <form className="mt-6 grid gap-3 rounded-xl border border-ink-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <Label htmlFor="action">동작 코드</Label>
          <Input id="action" name="action" placeholder="예: order.status_changed" defaultValue={query.action} />
        </div>
        <div>
          <Label htmlFor="boothId">부스 ID</Label>
          <Input id="boothId" name="boothId" defaultValue={query.boothId} />
        </div>
        <div>
          <Label htmlFor="from">시작일</Label>
          <Input id="from" name="from" type="date" defaultValue={query.from} />
        </div>
        <div>
          <Label htmlFor="to">종료일</Label>
          <Input id="to" name="to" type="date" defaultValue={query.to} />
        </div>
        <Button type="submit" className="self-end">
          조회
        </Button>
      </form>
      {!parsed.success && (
        <p role="alert" className="mt-4 text-danger">
          검색 조건을 확인해 주세요. 날짜·부스 ID·동작 코드·페이지가 올바르지 않습니다.
        </p>
      )}
      {data && (
        <>
          <Card className="mt-5 overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <caption className="sr-only">관리자 변경 기록</caption>
                <thead className="bg-ink-50 text-left text-ink-600">
                  <tr>
                    {["시각", "행위자", "부스", "행동·대상", "변경 내용", "사유"].map((label) => (
                      <th key={label} scope="col" className="p-3">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {data.rows.map((log) => (
                    <tr key={log.id} className="align-top hover:bg-ink-25">
                      <td className="whitespace-nowrap p-3 text-ink-600">
                        {formatDate(log.createdAt)}
                        <br />
                        {formatTime(log.createdAt)}
                      </td>
                      <td className="max-w-36 p-3">
                        <b>{actorTypeLabel(log.actorType)}</b>
                        <details className="mt-1 text-xs text-ink-500">
                          <summary className="cursor-pointer">식별자</summary>
                          <p className="break-all">{log.actorId ?? "—"}</p>
                        </details>
                      </td>
                      <td className="max-w-40 p-3">
                        {log.boothId ? (
                          <Link href={`/admin/booth/${log.boothId}`} className="font-semibold text-brand-700">
                            {log.boothName ?? "삭제된 부스"}
                          </Link>
                        ) : (
                          "전체 시스템"
                        )}
                        <details className="mt-1 text-xs text-ink-500">
                          <summary className="cursor-pointer">부스 ID</summary>
                          <p className="break-all">{log.boothId ?? "—"}</p>
                        </details>
                      </td>
                      <td className="max-w-52 p-3">
                        <b>{auditActionLabel(log.action)}</b>
                        <p className="mt-1 text-xs text-ink-500">{targetTypeLabel(log.targetType)}</p>
                        <details className="mt-1 text-xs text-ink-500">
                          <summary className="cursor-pointer">기술 정보</summary>
                          <p className="break-all">
                            {log.action}
                            <br />
                            {log.targetId ?? "—"}
                          </p>
                        </details>
                      </td>
                      <td className="max-w-72 p-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <p className="mb-1 text-xs font-bold text-ink-500">변경 전</p>
                            <Changes value={log.before} />
                          </div>
                          <div>
                            <p className="mb-1 text-xs font-bold text-ink-500">변경 후</p>
                            <Changes value={log.after} />
                          </div>
                        </div>
                      </td>
                      <td className="max-w-52 break-words p-3">
                        {log.reason ?? "사유 없음"}
                        <details className="mt-1 text-xs text-ink-500">
                          <summary className="cursor-pointer">접속 정보</summary>
                          <p>{log.ip ?? "IP 없음"}</p>
                        </details>
                      </td>
                    </tr>
                  ))}
                  {!data.rows.length && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-ink-500">
                        검색 조건에 맞는 기록이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          <nav aria-label="변경 기록 페이지" className="mt-4 flex items-center justify-between">
            {query.page > 1 ? (
              <Link href={pageLink(query.page - 1)} className="min-h-12 p-3 font-semibold text-brand-700">
                이전
              </Link>
            ) : (
              <span />
            )}
            <span className="text-sm text-ink-600">{query.page}페이지</span>
            {data.hasNext && query.page < 10000 ? (
              <Link href={pageLink(query.page + 1)} className="min-h-12 p-3 font-semibold text-brand-700">
                다음
              </Link>
            ) : (
              <span />
            )}
          </nav>
        </>
      )}
    </AdminPageShell>
  );
}
