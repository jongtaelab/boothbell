import Link from "next/link";
import type { Metadata } from "next";
import { boothContext, requireAccount } from "@/lib/auth";
import { withBooth } from "@/lib/db/tx";
import { booth, team } from "@/lib/db/repo";
import { PageHeader, PageShell } from "@/components/app";
import { Card } from "@/components/ui";
import { ownSessionSummary } from "@/lib/domain/team";
import { WithdrawalForm } from "./withdrawal-form";
import { revokeOtherSessionsAction } from "./actions";
import { AccountSectionNav } from "./account-section-nav";
import { Banner } from "@/components/ui";
import { isSharedReviewBooth, SHARED_REVIEW_REASON } from "@/lib/policy";

export const metadata: Metadata = { title: "내 계정" };
const SESSION_TIME = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ sessions?: string }> }) {
  const session = await requireAccount();
  const [query, data, sessions] = await Promise.all([
    searchParams,
    withBooth(boothContext(session), async (tx) => {
      const [currentBooth, current, ownerCount] = await Promise.all([booth.current(tx), team.getCurrentAccount(tx), team.countOwners(tx)]);
      return { boothName: currentBooth?.name ?? "", accountEmail: current?.email ?? "", isLastOwner: session.role === "owner" && ownerCount < 2 };
    }),
    ownSessionSummary(session),
  ]);
  const sharedReview = isSharedReviewBooth(session.boothId);
  return (
    <PageShell>
      <PageHeader title="내 계정" description="계정과 로그인 기기, 탈퇴 범위를 확인합니다." />
      <AccountSectionNav current="account" showBilling={session.role === "owner"} />
      <Card className="p-5"><p className="font-semibold text-ink-900">{data.boothName}</p><p className="mt-1 text-sm text-ink-600">{data.accountEmail} · {session.role === "owner" ? "대표" : "팀원"}</p>{session.role === "owner" && <Link href="/app/account/billing" className="mt-4 inline-flex h-11 items-center rounded-md border border-ink-200 px-3 text-sm font-semibold text-brand-700 hover:border-brand-200">내 이용권 보기</Link>}</Card>
      <Card className="mt-5 p-5"><h2 className="font-bold text-ink-900">로그인 기기</h2><p className="mt-2 text-sm text-ink-600">현재 {sessions.activeCount}대 · 최근 {sessions.device}{sessions.lastSeenAt ? ` · ${SESSION_TIME.format(sessions.lastSeenAt)}` : ""}</p>{query.sessions === "revoked" && <p className="mt-2 text-sm text-brand-700">현재 기기를 제외한 로그인을 종료했습니다.</p>}{!sharedReview && <form action={revokeOtherSessionsAction}><button type="submit" className="mt-4 min-h-11 rounded-md border border-ink-200 px-3 text-sm font-semibold text-ink-700" disabled={sessions.activeCount < 2}>다른 모든 기기에서 로그아웃</button></form>}</Card>
      {sharedReview ? <Banner tone="warn" className="mt-8">{SHARED_REVIEW_REASON} 로그인 기기 정리와 탈퇴는 이 계정에서 막혀 있어요.</Banner> : <section className="mt-8"><h2 className="text-xl font-bold text-danger">위험 영역</h2><p className="mt-2 text-sm leading-relaxed text-ink-500">기본 삭제 유예는 7일입니다. 부스 전체 삭제는 처리 중 주문·환불·연결 구독이 없어야 합니다.</p><WithdrawalForm {...data} /></section>}
    </PageShell>
  );
}
