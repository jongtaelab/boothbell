"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Activity, SearchX } from "lucide-react";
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
import type { AdminEvent, AdminEventSeverity, AdminEventSource } from "@/lib/admin";
import { formatDate, formatTime } from "@/lib/format";

const SOURCE_LABEL: Record<AdminEventSource, string> = {
  audit: "변경 기록",
  order: "주문",
  payment: "결제",
  message: "문자·이메일",
  webhook: "웹훅",
  job: "운영 작업",
  alert: "경보",
};

const SEVERITY: Record<AdminEventSeverity, { label: string; tone: "neutral" | "warn" | "danger" }> = {
  normal: { label: "정보", tone: "neutral" },
  attention: { label: "확인 필요", tone: "warn" },
  critical: { label: "긴급", tone: "danger" },
};

export function EventList({
  initialEvents,
  initialSource,
  initialSeverity,
  initialQuery,
}: {
  initialEvents: AdminEvent[];
  initialSource: AdminEventSource | "all";
  initialSeverity: AdminEventSeverity | "attention" | "all";
  initialQuery: string;
}) {
  const [source, setSource] = useState<AdminEventSource | "all">(initialSource);
  const [severity, setSeverity] = useState<AdminEventSeverity | "attention" | "all">(initialSeverity);
  const [query, setQuery] = useState(initialQuery);
  const [visibleCount, setVisibleCount] = useState(50);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialEvents.filter(
      (event) =>
        (source === "all" || event.source === source) &&
        (severity === "all" || severity === "attention"
          ? severity === "all" || event.severity !== "normal"
          : event.severity === severity) &&
        (!q ||
          `${event.title} ${event.summary} ${event.boothName ?? ""} ${event.technicalCode}`.toLowerCase().includes(q)),
    );
  }, [initialEvents, query, severity, source]);
  const visibleRows = rows.slice(0, visibleCount);

  return (
    <>
      <section
        aria-label="운영 이벤트 필터"
        className="mt-6 grid gap-3 rounded-xl border border-ink-200 bg-white p-4 md:grid-cols-[1fr_190px_160px]"
      >
        <Input
          aria-label="이벤트 검색"
          placeholder="부스명·사건·기술 코드 검색"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Select value={source} onValueChange={(value) => setSource(value as AdminEventSource | "all")}>
          <SelectTrigger aria-label="이벤트 종류">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">모든 종류</SelectItem>
            {Object.entries(SOURCE_LABEL).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={severity}
          onValueChange={(value) => setSeverity(value as AdminEventSeverity | "attention" | "all")}
        >
          <SelectTrigger aria-label="심각도">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">모든 심각도</SelectItem>
            <SelectItem value="attention">조치 필요만</SelectItem>
            <SelectItem value="critical">긴급</SelectItem>
            <SelectItem value="normal">정보</SelectItem>
          </SelectContent>
        </Select>
      </section>
      <div className="mt-4 flex items-center justify-between text-sm text-ink-600">
        <p>
          최근 사건 <b className="tnum text-ink-900">{rows.length}</b>건
        </p>
        <p>10초마다 자동 갱신</p>
      </div>
      <Card className="mt-3 overflow-hidden p-0">
        {!initialEvents.length ? (
          <EmptyState
            icon={Activity}
            title="아직 운영 이벤트가 없습니다"
            description="주문·결제·발송·운영 작업이 발생하면 여기에 표시됩니다."
          />
        ) : !rows.length ? (
          <EmptyState icon={SearchX} title="조건에 맞는 이벤트가 없습니다" description="검색어나 필터를 바꿔 보세요." />
        ) : (
          <ol className="divide-y divide-ink-100">
            {visibleRows.map((event) => {
              const severityInfo = SEVERITY[event.severity];
              return (
                <li
                  key={event.id}
                  className="grid gap-3 p-4 hover:bg-ink-25 md:grid-cols-[120px_1fr_auto] md:items-start"
                >
                  <div>
                    <Badge tone={severityInfo.tone}>{severityInfo.label}</Badge>
                    <p className="mt-2 text-xs font-semibold text-ink-500">{SOURCE_LABEL[event.source]}</p>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-bold text-ink-900">{event.title}</h2>
                      {event.boothId && (
                        <Link href={`/admin/booth/${event.boothId}`} className="text-sm font-semibold text-brand-700">
                          {event.boothName ?? "부스 상세"}
                        </Link>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-ink-600">{event.summary}</p>
                    <details className="mt-2 text-xs text-ink-500">
                      <summary className="cursor-pointer font-semibold">기술 정보</summary>
                      <p className="mt-1 break-all">
                        {event.technicalCode} · {event.id}
                      </p>
                    </details>
                  </div>
                  <div className="text-left text-xs text-ink-500 md:text-right">
                    <p>
                      {formatDate(event.occurredAt)} {formatTime(event.occurredAt)}
                    </p>
                    <p className="mt-1 font-semibold text-ink-700">{event.status}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
      {visibleRows.length < rows.length && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            className="min-h-11 rounded-xl border border-ink-300 bg-white px-5 text-sm font-bold text-ink-800 hover:bg-ink-50"
            onClick={() => setVisibleCount((count) => count + 50)}
          >
            이전 이벤트 더 보기 ({rows.length - visibleRows.length}건 남음)
          </button>
        </div>
      )}
    </>
  );
}
