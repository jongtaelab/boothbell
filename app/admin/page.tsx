/** 관리자 운영 개요. 저민감 집계는 자동 갱신하되 read 감사 행을 매번 만들지 않는다. */
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, Building2, MonitorSmartphone, SearchX, ShoppingBag } from "lucide-react";
import {
  Badge,
  Card,
  EmptyState,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import { adminData, adminObserve } from "@/lib/admin";
import { boothStatusLabel, healthTone, subscriptionStatusLabel } from "@/lib/admin/labels";
import { formatDate, formatTime } from "@/lib/format";
import { AdminPageShell } from "./_components/admin-page-shell";
import { AutoRefresh } from "./_components/auto-refresh";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "운영 개요" };

type DashboardRow = Awaited<ReturnType<typeof adminData.dashboard>>[number];

function boothHealth(row: DashboardRow): { label: string; tone: "neutral" | "warn" | "danger" | "done" } {
  if (row.status === "suspended" || row.status === "deleting") return { label: "긴급", tone: "danger" };
  if (row.issues > 0 || row.delayedOrders > 0 || row.staleDevices > 0) return { label: "확인 필요", tone: "warn" };
  if (row.status === "active") return { label: "정상", tone: "done" };
  return { label: "설정 확인", tone: "neutral" };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const query = await searchParams;
  const observed = await adminObserve(async (tx) => {
    const [booths, billing, unlistedSchools] = await Promise.all([
      adminData.dashboard(tx),
      adminData.billingHealth(tx),
      adminData.unlistedSchools(tx),
    ]);
    return { booths, billing, unlistedSchools };
  });
  if (!observed) redirect("/admin/login");
  const { booths: data, billing, unlistedSchools } = observed;
  const q = query.q?.trim().toLowerCase() ?? "";
  const rows = data.filter(
    (row) =>
      (!q || row.name.toLowerCase().includes(q)) &&
      (!query.status || query.status === "all" || row.status === query.status),
  );
  const attentionRows = data.filter((row) => boothHealth(row).label !== "정상");
  const billingAttention =
    billing.conflicts + billing.pending + billing.unprocessed + billing.unmatched + billing.failedMails;
  const totalAttention = attentionRows.length + billingAttention + unlistedSchools.length;

  return (
    <AdminPageShell
      eyebrow="전체 운영"
      title="운영 개요"
      description="서비스 전체 상태를 확인하고 문제가 있는 부스의 주문·결제·기기·발송 기록으로 이동합니다. 목록에는 매출 금액을 표시하지 않습니다."
      status={<AutoRefresh seconds={10} />}
    >
      <section aria-label="운영 핵심 지표" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric
          icon={AlertTriangle}
          label="확인 필요"
          value={totalAttention}
          tone={totalAttention ? "danger" : "normal"}
          href="/admin/events?severity=attention"
        />
        <Metric
          icon={Building2}
          label="영업 중 부스"
          value={data.filter((row) => row.openDay).length}
          detail={`전체 ${data.length}곳`}
        />
        <Metric
          icon={ShoppingBag}
          label="오늘 주문"
          value={data.reduce((sum, row) => sum + row.todayOrders, 0)}
          detail={`지연 ${data.reduce((sum, row) => sum + row.delayedOrders, 0)}건`}
        />
        <Metric
          icon={MonitorSmartphone}
          label="연결 기기"
          value={data.reduce((sum, row) => sum + row.devices, 0)}
          detail={`접속 지연 ${data.reduce((sum, row) => sum + row.staleDevices, 0)}대`}
        />
      </section>

      {(billingAttention > 0 || billing.webhookStale) && (
        <Card className="mt-6 border-warn-line bg-warn-bg p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="font-bold text-ink-900">결제·발송 확인이 필요합니다</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-700">
                정보 불일치 {billing.conflicts}건 · 30분 넘게 확인 중 {billing.pending}건 · 처리 대기 웹훅{" "}
                {billing.unprocessed}건 · 미연결 웹훅 {billing.unmatched}건 · 이메일 실패 {billing.failedMails}건
                {billing.webhookStale ? " · 마지막 웹훅 수신 후 24시간 경과" : ""}
              </p>
            </div>
            <Link
              href="/admin/events?source=payment"
              className="shrink-0 rounded-lg px-3 py-2 text-sm font-bold text-brand-800 hover:bg-white"
            >
              결제 이벤트 보기 →
            </Link>
          </div>
        </Card>
      )}

      <section className="mt-8" aria-labelledby="attention-heading">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 id="attention-heading" className="text-xl font-bold text-ink-900">
              확인 필요
            </h2>
            <p className="mt-1 text-sm text-ink-600">운영자가 먼저 확인할 부스입니다.</p>
          </div>
          <Link href="/admin/events" className="text-sm font-bold text-brand-700">
            전체 이벤트 →
          </Link>
        </div>
        {attentionRows.length ? (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {attentionRows.slice(0, 6).map((row) => {
              const health = boothHealth(row);
              const reasons = [
                row.issues ? `결제·발송 ${row.issues}건` : "",
                row.delayedOrders ? `지연 주문 ${row.delayedOrders}건` : "",
                row.staleDevices ? `접속 지연 기기 ${row.staleDevices}대` : "",
                row.status !== "active" ? boothStatusLabel(row.status) : "",
              ].filter(Boolean);
              return (
                <Link
                  key={row.id}
                  href={`/admin/booth/${row.id}`}
                  className="rounded-xl border border-ink-200 bg-white p-4 hover:border-brand-300"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-bold text-ink-900">{row.name}</p>
                    <Badge tone={health.tone}>{health.label}</Badge>
                  </div>
                  <p className="mt-2 text-sm text-ink-600">{reasons.join(" · ") || "상태를 확인해 주세요"}</p>
                </Link>
              );
            })}
          </div>
        ) : (
          <Card className="mt-4">
            <EmptyState
              icon={SearchX}
              title="지금 확인할 부스가 없습니다"
              description="자동 갱신으로 새로운 이상 상태를 확인합니다."
            />
          </Card>
        )}
      </section>

      <section className="mt-8" aria-labelledby="booth-heading">
        <div>
          <h2 id="booth-heading" className="text-xl font-bold text-ink-900">
            부스 현황
          </h2>
          <p className="mt-1 text-sm text-ink-600">부스명과 운영 상태로 찾을 수 있습니다.</p>
        </div>
        <form className="mt-4 grid gap-3 rounded-xl border border-ink-200 bg-white p-4 sm:grid-cols-[1fr_180px_auto]">
          <Input name="q" aria-label="부스명 검색" placeholder="부스명 검색" defaultValue={query.q} />
          <Select name="status" defaultValue={query.status ?? "all"}>
            <SelectTrigger aria-label="부스 상태" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="start" sideOffset={6}>
              <SelectItem value="all">모든 상태</SelectItem>
              <SelectItem value="active">운영 가능</SelectItem>
              <SelectItem value="setup">설정 중</SelectItem>
              <SelectItem value="closed">영업 마감</SelectItem>
              <SelectItem value="suspended">운영 정지</SelectItem>
              <SelectItem value="deleting">탈퇴 처리 중</SelectItem>
            </SelectContent>
          </Select>
          <button className="min-h-12 rounded-xl bg-brand-700 px-5 font-semibold text-white hover:bg-brand-600">
            조회
          </button>
        </form>
        <Card className="mt-4 overflow-hidden p-0">
          {rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <caption className="sr-only">검색된 부스 운영 현황</caption>
                <thead className="bg-ink-50 text-left text-ink-600">
                  <tr>
                    <th className="p-3">부스</th>
                    <th className="p-3">건강도</th>
                    <th className="p-3">운영</th>
                    <th className="p-3">오늘 주문</th>
                    <th className="p-3">기기</th>
                    <th className="p-3">이용권</th>
                    <th className="p-3">최근 활동</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {rows.map((row) => {
                    const health = boothHealth(row);
                    return (
                      <tr key={row.id} className="align-top hover:bg-ink-25">
                        <td className="p-3">
                          <Link href={`/admin/booth/${row.id}`} className="font-bold text-brand-700">
                            {row.name}
                          </Link>
                          <p className="mt-1 text-xs text-ink-500">생성 {formatDate(row.createdAt)}</p>
                        </td>
                        <td className="p-3">
                          <Badge tone={health.tone}>{health.label}</Badge>
                          {row.issues > 0 && <p className="mt-1 text-xs text-danger">이상 {row.issues}건</p>}
                        </td>
                        <td className="p-3">
                          <Badge tone={healthTone(row.status)}>{boothStatusLabel(row.status)}</Badge>
                          <p className="mt-1 text-xs text-ink-500">
                            {row.openDay ? `${row.openDay.serviceDate} 영업 중` : "열린 영업일 없음"}
                          </p>
                        </td>
                        <td className="tnum p-3">
                          <b>{row.todayOrders}</b>건
                          {row.delayedOrders > 0 && <p className="text-xs text-danger">지연 {row.delayedOrders}건</p>}
                        </td>
                        <td className="tnum p-3">
                          <b>{row.devices}</b>대
                          {row.staleDevices > 0 && <p className="text-xs text-warn">접속 지연 {row.staleDevices}대</p>}
                        </td>
                        <td className="p-3">
                          {row.subscription ? (
                            <>
                              <span>{subscriptionStatusLabel(row.subscription.status)}</span>
                              <p className="text-xs text-ink-500">~ {formatDate(row.subscription.periodEnd)}</p>
                            </>
                          ) : (
                            "없음"
                          )}
                        </td>
                        <td className="p-3 text-ink-600">
                          {row.lastOrderAt
                            ? `주문 ${formatTime(row.lastOrderAt)}`
                            : row.lastSeenAt
                              ? `기기 ${formatTime(row.lastSeenAt)}`
                              : "활동 없음"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={SearchX}
              title="조건에 맞는 부스가 없습니다"
              description="검색어나 상태 필터를 바꿔 보세요."
            />
          )}
        </Card>
      </section>
    </AdminPageShell>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  detail,
  tone = "normal",
  href,
}: {
  icon: typeof AlertTriangle;
  label: string;
  value: number;
  detail?: string;
  tone?: "normal" | "danger";
  href?: string;
}) {
  const body = (
    <Card className={tone === "danger" && value ? "border-danger-line bg-danger-bg p-4" : "p-4"}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-600">{label}</p>
        <Icon size={18} className={tone === "danger" && value ? "text-danger" : "text-ink-400"} aria-hidden />
      </div>
      <p className="tnum mt-2 text-2xl font-black text-ink-900">{value.toLocaleString("ko-KR")}</p>
      {detail && <p className="mt-1 text-xs text-ink-500">{detail}</p>}
    </Card>
  );
  return href ? (
    <Link
      href={href}
      className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
    >
      {body}
    </Link>
  ) : (
    body
  );
}
