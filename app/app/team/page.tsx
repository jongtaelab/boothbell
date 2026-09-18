/** B7. 팀원과 역할 관리. */
import { PageHeader, PageShell } from "@/components/app";
import { Banner } from "@/components/ui";
import { accountAccess, boothContext, requireOwner } from "@/lib/auth";
import { team } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { teamSessionSummaries } from "@/lib/domain/team";
import { authorize, isSharedReviewBooth, SHARED_REVIEW_REASON } from "@/lib/policy";
import { TeamManager } from "./team-manager";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "팀원 · 권한" };

export default async function Page() {
  const session = await requireOwner();
  const [data, sessions] = await Promise.all([
    withBooth(boothContext(session), async (tx) => ({ members: await team.listAccounts(tx), invites: await team.listActiveInvites(tx) })),
    teamSessionSummaries(session),
  ]);
  const readOnly = !authorize(accountAccess(session), "team.manage").allowed;
  return <PageShell><PageHeader title="팀원 · 권한" description="운영 팀원을 초대하고 역할을 관리해요." />{readOnly && <Banner tone="warn" className="mb-4">{isSharedReviewBooth(session.boothId) ? SHARED_REVIEW_REASON : "현재 부스는 읽기 전용이라 팀 구성을 바꿀 수 없어요."}</Banner>}<TeamManager members={data.members} invites={data.invites} sessions={sessions} currentAccountId={session.accountId} readOnly={readOnly} /></PageShell>;
}
