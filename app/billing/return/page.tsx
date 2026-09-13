import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BillingReturnState, type BillingReturnStatus } from "@/components/billing";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "이용권 결제 확인" };

const PREVIEW_STATES = new Set<BillingReturnStatus>(["pending", "active", "delayed", "cancelled", "failed", "conflict"]);

export default async function BillingReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login?next=/billing/return");
  const query = await searchParams;
  const isPreview = process.env.NODE_ENV !== "production" && PREVIEW_STATES.has(query.preview as BillingReturnStatus);
  const status: BillingReturnStatus = isPreview ? query.preview as BillingReturnStatus : "unavailable";

  return (
    <main className="flex min-h-dvh items-start justify-center bg-ink-50 px-4 py-10 sm:items-center">
      <div className="w-full max-w-[560px]">
        <Link href="/" className="text-sm font-bold text-brand-700">부스벨</Link>
        <div className="mt-4"><BillingReturnState status={status} preview={isPreview} /></div>
      </div>
    </main>
  );
}
