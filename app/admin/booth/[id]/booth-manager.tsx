"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Activity, CreditCard, History, Mail, MonitorSmartphone, Settings, ShoppingBag } from "lucide-react";
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import { useOperationDialog } from "@/components/app";
import { formatDate, formatTime, formatWon } from "@/lib/format";
import { STATUS_LABEL, PAYMENT_METHOD_LABEL } from "@/lib/order-status";
import {
  actorTypeLabel,
  auditActionLabel,
  boothStatusLabel,
  checkoutStatusLabel,
  deliveryStatusLabel,
  emailTemplateLabel,
  healthTone,
  kioskModeLabel,
  planLabel,
  subscriptionStatusLabel,
  targetTypeLabel,
  transactionKindLabel,
} from "@/lib/admin/labels";
import { readBoothAction, changeBoothAction, revealContactAction, type BoothDetail } from "./actions";

type Tab = "overview" | "orders" | "payments" | "devices" | "messages" | "changes" | "actions";
const TABS: { id: Tab; label: string; icon: typeof Activity }[] = [
  { id: "overview", label: "개요", icon: Activity },
  { id: "orders", label: "주문", icon: ShoppingBag },
  { id: "payments", label: "결제", icon: CreditCard },
  { id: "devices", label: "기기", icon: MonitorSmartphone },
  { id: "messages", label: "메시지", icon: Mail },
  { id: "changes", label: "변경 기록", icon: History },
  { id: "actions", label: "운영 조치", icon: Settings },
];

export function BoothManager({ boothId }: { boothId: string }) {
  const [reason, setReason] = useState("");
  const [data, setData] = useState<BoothDetail>();
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [contact, setContact] = useState<{ id: string; phone: string }>();
  const [lastUpdated, setLastUpdated] = useState<Date>();
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [pending, startTransition] = useTransition();
  const { confirmOperation, operationDialog } = useOperationDialog(pending);
  const validReason = reason.trim().length >= 3 && reason.trim().length <= 300;

  const refresh = useCallback(async () => {
    setContact(undefined);
    const result = await readBoothAction({ boothId, reason });
    setData(result.ok ? result.data : undefined);
    setError(result.ok ? undefined : result.error);
    if (result.ok) setLastUpdated(new Date());
    return result.ok;
  }, [boothId, reason]);

  useEffect(() => {
    if (!data || !autoRefresh || !validReason) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible")
        startTransition(async () => {
          await refresh();
        });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, data, refresh, validReason]);

  async function mutate(kind: "state" | "subscription", extra: Record<string, unknown>) {
    if (!validReason) {
      setError("사유를 3자 이상 300자 이하로 적어 주세요.");
      return;
    }
    if (
      !(await confirmOperation(
        kind === "state"
          ? extra.suspend
            ? "이 부스의 운영을 정지할까요?"
            : "정지 전 상태로 복원할까요? 이전 상태 기록이 없으면 준비 상태로 복원합니다."
          : "서비스 이용권 상태와 종료 시간을 수동 조정할까요?",
      ))
    )
      return;
    startTransition(async () => {
      setError(undefined);
      setNotice(undefined);
      setContact(undefined);
      const result = await changeBoothAction(kind, { boothId, reason, ...extra });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const refreshed = await refresh();
      setNotice(
        refreshed
          ? "변경과 감사 기록을 저장하고 최신 상태를 확인했습니다."
          : "변경은 저장했습니다. 최신 정보 조회를 다시 시도해 주세요.",
      );
    });
  }

  function reveal(id: string) {
    startTransition(async () => {
      setContact(undefined);
      setError(undefined);
      const result = await revealContactAction({ boothId, orderId: id, reason });
      if (result.ok) setContact({ id, phone: result.phone });
      else setError(result.error);
    });
  }

  return (
    <div className="mt-6 space-y-5">
      <Card className="p-5">
        <form
          className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            startTransition(async () => {
              setNotice(undefined);
              await refresh();
            });
          }}
        >
          <div>
            <Label htmlFor="admin-reason">조회·변경 사유</Label>
            <Input
              id="admin-reason"
              className="mt-2"
              value={reason}
              minLength={3}
              maxLength={300}
              required
              disabled={pending}
              onChange={(event) => {
                setReason(event.target.value);
                setContact(undefined);
              }}
              aria-describedby="reason-help"
            />
            <p id="reason-help" className="mt-2 text-sm text-ink-600">
              지원 요청과 조치 목적을 적어 주세요. 전화번호·계좌번호는 사유에 적지 마세요. 같은 사유의 자동 갱신은
              10분에 한 번만 조회 기록을 남깁니다.
            </p>
          </div>
          <Button type="submit" loading={pending && !data} disabled={!validReason}>
            사유 기록 후 상세 조회
          </Button>
        </form>
      </Card>
      {error && <Banner tone="danger">{error}</Banner>}
      {notice && <Banner tone="info">{notice}</Banner>}
      {data && (
        <>
          <section className="flex flex-col gap-4 rounded-xl border border-ink-200 bg-white p-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-black text-ink-900">{data.info.name}</h2>
                <Badge tone={healthTone(data.info.status)}>{boothStatusLabel(data.info.status)}</Badge>
              </div>
              <p className="mt-2 text-sm text-ink-600">
                {affiliation(data)} · 생성 {formatDate(data.info.createdAt)}
              </p>
              <p className="mt-1 text-sm text-ink-600">
                입금 계좌 {data.info.bankName ?? "미등록"} {data.info.maskedAccount}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
              <span>{lastUpdated ? `${formatTime(lastUpdated)} 갱신` : "갱신 시각 없음"}</span>
              <Button
                type="button"
                variant="ghost"
                className="min-h-10 px-3"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    await refresh();
                  })
                }
              >
                지금 갱신
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="min-h-10 px-3"
                aria-pressed={autoRefresh}
                onClick={() => setAutoRefresh((value) => !value)}
              >
                5초 갱신 {autoRefresh ? "켬" : "끔"}
              </Button>
            </div>
          </section>
          <div className="overflow-x-auto border-b border-ink-200">
            <div role="tablist" aria-label="부스 상세 항목" className="flex min-w-max gap-1">
              {TABS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  aria-controls={`panel-${id}`}
                  className={
                    tab === id
                      ? "flex min-h-12 items-center gap-2 border-b-2 border-brand-700 px-4 font-bold text-brand-800"
                      : "flex min-h-12 items-center gap-2 border-b-2 border-transparent px-4 font-semibold text-ink-500 hover:text-ink-900"
                  }
                  onClick={() => setTab(id)}
                >
                  <Icon size={17} aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <section id={`panel-${tab}`} role="tabpanel">
            {tab === "overview" && <Overview data={data} />}
            {tab === "orders" && (
              <Orders
                data={data}
                contact={contact}
                pending={pending}
                validReason={validReason}
                reveal={reveal}
                hideContact={() => setContact(undefined)}
              />
            )}
            {tab === "payments" && <Payments data={data} />}
            {tab === "devices" && <Devices data={data} />}
            {tab === "messages" && <Messages data={data} />}
            {tab === "changes" && <Changes data={data} />}
            {tab === "actions" && <Actions data={data} pending={pending} validReason={validReason} mutate={mutate} />}
          </section>
        </>
      )}
      {operationDialog}
    </div>
  );
}

function affiliation(data: BoothDetail): string {
  if (data.info.eventKind === "school")
    return `학교 축제 · ${data.info.schoolName ?? "학교 미입력"}${data.info.department ? ` · ${data.info.department}` : ""}`;
  if (data.info.eventKind === "other") return `그 밖의 행사${data.info.eventName ? ` · ${data.info.eventName}` : ""}`;
  return "소속 미입력";
}

function Overview({ data }: { data: BoothDetail }) {
  const latestSub = data.subscriptions[0];
  const openDay = data.days.find((day) => !day.closedAt);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h3 className="font-bold text-ink-900">운영 상태</h3>
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <Stat label="영업" value={openDay ? `${openDay.serviceDate} 영업 중` : "열린 영업일 없음"} />
          <Stat label="오늘 주문" value={`${data.orders.length}건 (최근 100건 범위)`} />
          <Stat label="연결 기기" value={`${data.kiosks.filter((row) => !row.revokedAt).length}대`} />
          <Stat
            label="최근 영업 시작"
            value={openDay ? `${formatDate(openDay.openedAt)} ${formatTime(openDay.openedAt)}` : "—"}
          />
        </dl>
      </Card>
      <Card className="p-5">
        <h3 className="font-bold text-ink-900">이용권</h3>
        {latestSub ? (
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <Stat label="상품" value={planLabel(latestSub.plan)} />
            <Stat label="상태" value={subscriptionStatusLabel(latestSub.status)} />
            <Stat label="시작" value={formatDate(latestSub.periodStart)} />
            <Stat label="종료" value={formatDate(latestSub.periodEnd)} />
          </dl>
        ) : (
          <p className="mt-4 text-sm text-ink-600">등록된 이용권이 없습니다.</p>
        )}
      </Card>
      <Card className="p-5 lg:col-span-2">
        <h3 className="font-bold text-ink-900">계정</h3>
        {data.accounts.length ? (
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {data.accounts.map((account) => (
              <li key={account.id} className="rounded-lg bg-ink-50 p-3">
                <p className="font-semibold">
                  {account.name} · {account.role === "owner" ? "소유자" : "팀원"}
                </p>
                <p className="mt-1 text-sm text-ink-600">
                  {account.maskedEmail} · 최근 로그인 {formatDate(account.lastLoginAt)}{" "}
                  {formatTime(account.lastLoginAt)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-600">계정이 없습니다.</p>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-ink-500">{label}</dt>
      <dd className="mt-1 font-semibold text-ink-900">{value}</dd>
    </div>
  );
}

function Orders({
  data,
  contact,
  pending,
  validReason,
  reveal,
  hideContact,
}: {
  data: BoothDetail;
  contact?: { id: string; phone: string };
  pending: boolean;
  validReason: boolean;
  reveal: (id: string) => void;
  hideContact: () => void;
}) {
  if (!data.orders.length)
    return (
      <Card>
        <EmptyState
          icon={ShoppingBag}
          title="주문이 없습니다"
          description="이 부스에 주문이 접수되면 여기에 표시됩니다."
        />
      </Card>
    );
  return (
    <Card className="overflow-hidden p-0">
      <div className="border-b border-ink-100 p-4">
        <h3 className="font-bold">최근 주문 100건</h3>
        <p className="mt-1 text-sm text-ink-600">상태·결제·메뉴·접수 시각을 확인합니다.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-sm">
          <caption className="sr-only">최근 주문 목록</caption>
          <thead className="bg-ink-50 text-ink-600">
            <tr>
              {["번호", "상태", "결제", "금액", "메뉴", "연락처", "접수"].map((label) => (
                <th className="p-3" key={label}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {data.orders.map((order) => (
              <tr key={order.id} className="align-top">
                <td className="tnum p-3 font-bold">{order.queueNumber}</td>
                <td className="p-3">{STATUS_LABEL[order.status]}</td>
                <td className="p-3">{PAYMENT_METHOD_LABEL[order.paymentMethod]}</td>
                <td className="tnum p-3">{formatWon(order.totalAmount)}</td>
                <td className="max-w-60 p-3">
                  {data.items
                    .filter((item) => item.orderId === order.id)
                    .map((item) => `${item.name} ${item.quantity}개`)
                    .join(", ")}
                </td>
                <td className="p-3">
                  {contact?.id === order.id ? (
                    <div>
                      <span>{contact.phone}</span>
                      <Button type="button" variant="ghost" className="ml-2 min-h-10" onClick={hideContact}>
                        숨기기
                      </Button>
                    </div>
                  ) : (
                    <div>
                      {order.maskedPhone}
                      {order.hasContact && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="ml-2 min-h-10"
                          disabled={pending || !validReason}
                          onClick={() => reveal(order.id)}
                        >
                          전체 보기
                        </Button>
                      )}
                    </div>
                  )}
                </td>
                <td className="whitespace-nowrap p-3">
                  {formatDate(order.createdAt)} {formatTime(order.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Payments({ data }: { data: BoothDetail }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h3 className="font-bold">최근 결제 시도</h3>
        {data.checkouts.length ? (
          <ul className="mt-3 divide-y divide-ink-100">
            {data.checkouts.map((row) => (
              <li key={row.id} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold">{planLabel(row.plan_key)}</p>
                  <Badge tone={healthTone(row.status)}>{checkoutStatusLabel(row.status)}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink-600">
                  예상 금액 {formatWon(row.expected_amount)} · {formatDate(row.created_at)} {formatTime(row.created_at)}
                </p>
                {row.refund_requested && <p className="mt-1 text-sm font-semibold text-warn">환불 요청 있음</p>}
                <details className="mt-1 text-xs text-ink-500">
                  <summary>기술 정보</summary>
                  <p className="break-all">
                    checkout {row.id} · 거래 연결 {row.has_merchant ? "있음" : "없음"}
                  </p>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-600">결제 시도가 없습니다.</p>
        )}
      </Card>
      <Card className="p-5">
        <h3 className="font-bold">거래 원장</h3>
        {data.transactions.length ? (
          <ul className="mt-3 divide-y divide-ink-100">
            {data.transactions.map((row) => (
              <li key={row.id} className="py-3">
                <div className="flex justify-between gap-3">
                  <p className="font-semibold">{transactionKindLabel(row.kind)}</p>
                  <p className="tnum font-bold">{formatWon(row.amount)}</p>
                </div>
                <p className="mt-1 text-sm text-ink-600">
                  {formatDate(row.occurred_at)} {formatTime(row.occurred_at)} · {row.provider}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-600">거래 기록이 없습니다.</p>
        )}
      </Card>
    </div>
  );
}

function Devices({ data }: { data: BoothDetail }) {
  return (
    <Card className="p-5">
      <h3 className="font-bold">등록 기기</h3>
      {data.kiosks.length ? (
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {data.kiosks.map((row) => {
            return (
              <li key={row.id} className="rounded-lg border border-ink-200 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-bold">{row.name}</p>
                  <Badge tone={row.revokedAt ? "danger" : row.stale ? "warn" : "done"}>
                    {row.revokedAt ? "연결 해제" : row.stale ? "접속 지연" : "온라인"}
                  </Badge>
                </div>
                <p className="mt-2 text-sm text-ink-600">
                  {kioskModeLabel(row.mode)} · 마지막 접속 {formatDate(row.lastSeen)} {formatTime(row.lastSeen)}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-ink-600">등록된 기기가 없습니다.</p>
      )}
    </Card>
  );
}

function Messages({ data }: { data: BoothDetail }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h3 className="font-bold">문자</h3>
        {data.notifications.length ? (
          <ul className="mt-3 divide-y divide-ink-100">
            {data.notifications.map((row) => (
              <li key={row.id} className="py-3">
                <div className="flex justify-between gap-3">
                  <p className="font-semibold">{deliveryStatusLabel(row.status)}</p>
                  <Badge tone={healthTone(row.status)}>{deliveryStatusLabel(row.status)}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink-600">
                  시도 {row.attempts}회 · {formatDate(row.createdAt)} {formatTime(row.createdAt)}
                  {row.lastErrorCode ? ` · 오류 ${row.lastErrorCode}` : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-600">문자 발송 기록이 없습니다.</p>
        )}
      </Card>
      <Card className="p-5">
        <h3 className="font-bold">이메일</h3>
        {data.mails.length ? (
          <ul className="mt-3 divide-y divide-ink-100">
            {data.mails.map((row) => (
              <li key={row.id} className="py-3">
                <div className="flex justify-between gap-3">
                  <p className="font-semibold">{emailTemplateLabel(row.template)}</p>
                  <Badge tone={healthTone(row.status)}>{deliveryStatusLabel(row.status)}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink-600">
                  시도 {row.attempts}회 · {formatDate(row.created_at)} {formatTime(row.created_at)}
                  {row.last_error_code ? ` · 오류 ${row.last_error_code}` : ""}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-600">이메일 발송 기록이 없습니다.</p>
        )}
      </Card>
    </div>
  );
}

function Changes({ data }: { data: BoothDetail }) {
  return (
    <Card className="overflow-hidden p-0">
      {data.changes.length ? (
        <ol className="divide-y divide-ink-100">
          {data.changes.map((row) => (
            <li key={row.id} className="grid gap-2 p-4 sm:grid-cols-[1fr_auto]">
              <div>
                <p className="font-bold">{auditActionLabel(row.action)}</p>
                <p className="mt-1 text-sm text-ink-600">
                  {actorTypeLabel(row.actorType)} · {targetTypeLabel(row.targetType)} · {row.reason ?? "사유 없음"}
                </p>
                <details className="mt-1 text-xs text-ink-500">
                  <summary>기술 정보</summary>
                  <p className="break-all">
                    {row.action} · {row.targetId ?? "대상 ID 없음"}
                  </p>
                </details>
              </div>
              <p className="text-xs text-ink-500">
                {formatDate(row.createdAt)} {formatTime(row.createdAt)}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState
          icon={History}
          title="변경 기록이 없습니다"
          description="이 부스에서 상태가 바뀌면 여기에 표시됩니다."
        />
      )}
    </Card>
  );
}

function Actions({
  data,
  pending,
  validReason,
  mutate,
}: {
  data: BoothDetail;
  pending: boolean;
  validReason: boolean;
  mutate: (kind: "state" | "subscription", extra: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-4 border-danger-line p-5">
        <div>
          <h3 className="font-bold">부스 운영 상태</h3>
          <p className="mt-2 text-sm text-ink-600">
            정지하면 부스 운영 화면과 주문 접수가 제한됩니다. 조회와 조치를 분리해 확인하세요.
          </p>
        </div>
        <Button
          type="button"
          variant={data.info.status === "suspended" ? "primary" : "danger"}
          disabled={pending || !validReason || data.info.status === "deleting"}
          onClick={() => mutate("state", { suspend: data.info.status !== "suspended" })}
        >
          {data.info.status === "suspended" ? "정지 해제" : "부스 운영 정지"}
        </Button>
      </Card>
      <Card className="space-y-4 p-5">
        <div>
          <h3 className="font-bold">서비스 이용권 수동 조정</h3>
          <p className="mt-2 text-sm text-ink-600">
            결제 취소나 환불은 실행되지 않습니다. 결제 연동 이용권은 이후 결제 이벤트에 따라 다시 갱신될 수 있습니다.
          </p>
        </div>
        <form
          key={data.subscriptions[0]?.periodEnd?.toISOString() ?? "new"}
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const raw = String(fields.get("periodEnd"));
            const end = new Date(`${raw}+09:00`);
            if (!Number.isFinite(end.getTime())) return;
            void mutate("subscription", {
              subscriptionId: data.subscriptions[0]?.id ?? null,
              periodEnd: end.toISOString(),
              status: String(fields.get("status")),
            });
          }}
        >
          <div>
            <Label htmlFor="sub-end">종료 일시 (한국 시간)</Label>
            <Input id="sub-end" name="periodEnd" type="datetime-local" className="mt-2" required disabled={pending} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sub-state">상태</Label>
            <Select name="status" defaultValue="active" disabled={pending}>
              <SelectTrigger id="sub-state">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">사용 가능</SelectItem>
                <SelectItem value="expired">만료</SelectItem>
                <SelectItem value="cancelled">갱신 취소 · 남은 기간 유효</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={pending || !validReason || data.info.status === "deleting"}>
            수동 조정
          </Button>
        </form>
      </Card>
    </div>
  );
}
