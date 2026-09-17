import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BillingReturnState, type BillingReturnStatus } from "@/components/billing";
import { ProductFrame } from "@/components/product-frame";
import { requireAccount } from "@/lib/auth";
import { billingOverview, type BillingView } from "@/lib/domain/billing";

export const metadata: Metadata = { title: "이용권 결제 확인" };
export const dynamic = "force-dynamic";

/**
 * 결제 복귀 화면.
 *
 * ★ URL 파라미터를 성공의 증거로 쓰지 않는다. 그로블에서 돌아온 주소에 무엇이 붙어 있든
 *   우리 DB 의 결제 시도와 이용권만 본다. → 그로블 폴더 02 §9
 */
const VIEW_TO_STATUS: Record<BillingView, BillingReturnStatus> = {
  none: "unavailable",
  pending: "pending",
  delayed: "delayed",
  active: "active",
  expired: "cancelled",
  conflict: "conflict",
  refund_pending: "refund_pending",
  refunded: "refunded",
};

export default async function BillingReturnPage() {
  const session = await requireAccount();
  if (!session) redirect("/login?next=/billing/return");
  const overview = await billingOverview(session);
  const status = VIEW_TO_STATUS[overview.view];
  const waiting = overview.view === "pending" || overview.view === "delayed";

  return (
    <ProductFrame>
      <main className="flex min-h-dvh items-start justify-center px-4 py-10 sm:items-center">
        <div className="w-full max-w-[560px]">
          <Link href="/" className="text-sm font-bold text-brand-700">부스벨</Link>
          <div className="mt-4">
            <BillingReturnState status={status} boothName={overview.boothName} />
          </div>
          {waiting && (
            <form className="mt-4 text-center">
              <button type="submit" className="inline-flex h-12 items-center justify-center rounded-md border border-ink-200 bg-white px-5 text-sm font-semibold text-ink-700 hover:border-ink-300">
                상태 다시 확인
              </button>
            </form>
          )}
        </div>
      </main>
    </ProductFrame>
  );
}
