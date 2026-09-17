import { redirect } from "next/navigation";
import { adminObserve, listAdminEvents, type AdminEventSource } from "@/lib/admin";
import { AdminPageShell } from "../_components/admin-page-shell";
import { AutoRefresh } from "../_components/auto-refresh";
import { EventList } from "./event-list";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "운영 이벤트" };

const SOURCES = new Set<AdminEventSource>(["audit", "order", "payment", "message", "webhook", "job", "alert"]);

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ source?: string; severity?: string; q?: string }>;
}) {
  const query = await searchParams;
  const events = await adminObserve((tx) => listAdminEvents(tx));
  if (!events) redirect("/admin/login");
  const source =
    query.source && SOURCES.has(query.source as AdminEventSource) ? (query.source as AdminEventSource) : "all";
  return (
    <AdminPageShell
      eyebrow="실시간 관제"
      title="운영 이벤트"
      description="주문·결제·기기 변경·문자·이메일·웹훅·운영 작업을 한국어 사건으로 모아 봅니다. 원문 개인정보와 인증 정보는 포함하지 않습니다."
      status={<AutoRefresh seconds={10} />}
    >
      <EventList
        initialEvents={events}
        initialSource={source}
        initialSeverity={query.severity === "attention" ? "attention" : "all"}
        initialQuery={query.q ?? ""}
      />
    </AdminPageShell>
  );
}
