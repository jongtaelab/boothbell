import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock3, CreditCard, XCircle } from "lucide-react";
import { Banner, Card } from "@/components/ui";

export type BillingReturnStatus =
  | "unavailable" | "pending" | "active" | "delayed" | "cancelled" | "failed" | "conflict"
  | "refund_pending" | "refunded";

const CONTENT: Record<BillingReturnStatus, {
  title: string;
  description: string;
  detail: string;
  icon: typeof Clock3;
  tone: "neutral" | "success" | "danger" | "warn";
}> = {
  unavailable: {
    title: "아직 결제 연동 전입니다",
    description: "플랜과 가격이 확정되면 그로블 결제창이 열립니다.",
    detail: "현재 화면에서는 실제 청구나 이용권 활성화가 일어나지 않습니다.",
    icon: CreditCard,
    tone: "neutral",
  },
  pending: {
    title: "결제 내역을 확인하고 있어요",
    description: "결제 확인과 이용권 연결이 끝날 때까지 잠시 기다려 주세요.",
    detail: "확인 중에는 다시 결제하지 마세요. 이 화면을 닫아도 확인은 계속됩니다.",
    icon: Clock3,
    tone: "neutral",
  },
  active: {
    title: "이용권이 준비됐어요",
    description: "선택한 축제 시작일부터 주문 운영을 시작할 수 있습니다.",
    detail: "그전에도 메뉴와 부스 설정을 미리 준비할 수 있습니다.",
    icon: CheckCircle2,
    tone: "success",
  },
  delayed: {
    title: "결제 내역을 계속 확인하고 있어요",
    description: "확인이 평소보다 늦어지고 있습니다.",
    detail: "이중 결제를 막기 위해 다시 결제하지 말고 잠시 후 상태를 확인해 주세요.",
    icon: AlertTriangle,
    tone: "warn",
  },
  cancelled: {
    title: "결제가 완료되지 않았어요",
    description: "결제창을 닫았거나 결제를 취소했습니다.",
    detail: "이용권은 활성화되지 않았습니다. 플랜 화면에서 다시 선택할 수 있습니다.",
    icon: XCircle,
    tone: "neutral",
  },
  failed: {
    title: "결제를 완료하지 못했어요",
    description: "결제수단을 확인한 뒤 다시 시도해 주세요.",
    detail: "청구 여부가 불분명하다면 다시 결제하지 말고 먼저 문의해 주세요.",
    icon: XCircle,
    tone: "danger",
  },
  conflict: {
    title: "결제 내역 확인이 필요해요",
    description: "상품이나 금액을 자동으로 확인하지 못했습니다.",
    detail: "이용권을 임의로 열지 않고 안전하게 확인하고 있습니다.",
    icon: AlertTriangle,
    tone: "warn",
  },
  refund_pending: {
    title: "환불 요청을 확인하고 있어요",
    description: "환불이 끝나기 전까지는 이용권을 그대로 쓸 수 있습니다.",
    detail: "환불이 확정되면 이용권이 종료되고 안내 메일을 보냅니다.",
    icon: Clock3,
    tone: "warn",
  },
  refunded: {
    title: "환불이 완료됐어요",
    description: "환불 처리가 확인되어 이용권이 종료됐습니다.",
    detail: "다시 이용하시려면 플랜 화면에서 새로 결제해 주세요.",
    icon: XCircle,
    tone: "neutral",
  },
};

const ICON_STYLE = {
  neutral: "bg-ink-50 text-ink-600",
  success: "bg-ok-bg text-ok",
  danger: "bg-danger-bg text-danger",
  warn: "bg-warn-bg text-warn",
} as const;

export function BillingReturnState({ status, preview = false, requestCode = null }: {
  status: BillingReturnStatus;
  preview?: boolean;
  /** 문의할 때 쓰는 짧은 번호. 개인정보도 아니고 이것만으로는 아무것도 열지 못한다. */
  requestCode?: string | null;
}) {
  const content = CONTENT[status];
  const Icon = content.icon;
  return (
    <Card className="p-6 sm:p-8" role="status" aria-live="polite">
      {preview && <Banner tone="warn" className="mb-6">개발 화면 상태 미리보기입니다. 실제 결제나 이용권 변경은 없습니다.</Banner>}
      <div className={`flex size-14 items-center justify-center rounded-full ${ICON_STYLE[content.tone]}`}>
        <Icon size={27} aria-hidden />
      </div>
      <h1 className="mt-6 text-2xl font-bold leading-tight text-ink-900">{content.title}</h1>
      <p className="mt-3 leading-relaxed text-ink-600">{content.description}</p>
      <p className="mt-4 rounded-lg bg-ink-50 p-4 text-sm leading-relaxed text-ink-700">{content.detail}</p>
      {requestCode && (
        <p className="mt-3 text-sm text-ink-500">
          문의하실 때 이 번호를 알려 주세요 — <span className="font-mono font-semibold text-ink-700">{requestCode}</span>
        </p>
      )}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        {status === "active" ? (
          <Link href="/app/settings" className="inline-flex h-12 items-center justify-center rounded-md bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-600">부스 설정 계속하기</Link>
        ) : (
          <Link href="/plans" className="inline-flex h-12 items-center justify-center rounded-md bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-600">플랜으로 돌아가기</Link>
        )}
        <Link href="/app/account/billing" className="inline-flex h-12 items-center justify-center rounded-md border border-ink-200 bg-white px-5 text-sm font-semibold text-ink-700 hover:border-ink-300">내 이용권 보기</Link>
      </div>
    </Card>
  );
}
