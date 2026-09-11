/** S2. 부스 상세 — 조회 전용. 민감정보는 마스킹한다. */
import { notFound, redirect } from "next/navigation";
import { Badge, Card } from "@/components/ui";
import { adminData, adminRead } from "@/lib/admin";
import { decrypt, maskAccount } from "@/lib/crypto";
import { formatDate, formatTime, formatWon } from "@/lib/format";
import { PAYMENT_METHOD_LABEL, STATUS_LABEL } from "@/lib/order-status";

const maskPhone = (value: string) => { const digits = value.replace(/\D/g, ""); return digits.length >= 7 ? `${digits.slice(0, 3)}-****-${digits.slice(-4)}` : "***"; };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await adminRead(`부스 상세 조회: ${id}`, (tx) => adminData.boothDetail(tx, id));
  if (data === null) redirect("/admin/login");
  if (!data) notFound();
  const maskedAccount = data.info.accountNumberEnc ? maskAccount(decrypt(data.info.accountNumberEnc)) : "미등록";
  return (
    <main className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6"><p className="text-xs font-bold text-brand-700">S2</p><div className="mt-1 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-black text-ink-900">{data.info.name}</h1><Badge>{data.info.status}</Badge></div><p className="mt-2 text-sm text-ink-500">생성 {formatDate(data.info.createdAt)} · 계좌 {data.info.bankName ?? "—"} {maskedAccount}</p><div className="mt-6 grid gap-5 lg:grid-cols-3"><Card className="p-5"><h2 className="font-bold text-ink-900">계정</h2><div className="mt-3 space-y-3">{data.accounts.map((account) => <div key={account.id}><p className="font-semibold">{account.name} · {account.role === "owner" ? "주인" : "운영"}</p><p className="text-sm text-ink-500">{account.email} · {formatDate(account.lastLoginAt)}</p></div>)}</div></Card><Card className="p-5"><h2 className="font-bold text-ink-900">기기</h2><div className="mt-3 space-y-3">{data.kiosks.map((kiosk) => <div key={kiosk.id}><p className="font-semibold">{kiosk.name} · {kiosk.mode}</p><p className="text-sm text-ink-500">최근 {formatDate(kiosk.lastSeen)} {kiosk.revokedAt ? "· 해제됨" : ""}</p></div>)}</div></Card><Card className="p-5"><h2 className="font-bold text-ink-900">구독</h2><div className="mt-3 space-y-3">{data.subscriptions.length ? data.subscriptions.map((sub) => <div key={sub.id}><p className="font-semibold">{sub.plan} · {sub.status}</p><p className="text-sm text-ink-500">{formatDate(sub.periodStart)} ~ {formatDate(sub.periodEnd)}</p></div>) : <p className="text-sm text-ink-500">연결된 구독 없음</p>}</div></Card></div><Card className="mt-6 overflow-hidden p-0"><div className="border-b border-ink-100 p-4"><h2 className="font-bold text-ink-900">최근 주문 100건</h2><p className="mt-1 text-sm text-ink-500">전화번호는 마스킹되어 표시됩니다. 전체 번호 조회 기능은 별도 사유 기록 경로가 연결되기 전까지 제공하지 않습니다.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead className="bg-ink-50 text-left text-ink-600"><tr><th className="p-3">번호</th><th className="p-3">상태</th><th className="p-3">결제</th><th className="p-3">금액</th><th className="p-3">메뉴</th><th className="p-3">전화번호</th><th className="p-3">접수</th></tr></thead><tbody className="divide-y divide-ink-100">{data.orders.map((order) => <tr key={order.id}><td className="tnum p-3 font-bold">{order.queueNumber}</td><td className="p-3">{STATUS_LABEL[order.status]}</td><td className="p-3">{PAYMENT_METHOD_LABEL[order.paymentMethod]}</td><td className="tnum p-3">{formatWon(order.totalAmount)}</td><td className="p-3">{data.items.filter((item) => item.orderId === order.id).map((item) => `${item.name} ${item.quantity}`).join(", ")}</td><td className="p-3">{order.phoneEnc ? maskPhone(decrypt(order.phoneEnc)) : "—"}</td><td className="p-3">{formatTime(order.createdAt)}</td></tr>)}</tbody></table></div></Card>
    </main>
  );
}
