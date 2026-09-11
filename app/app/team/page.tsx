/** B7. 팀원과 역할 관리. */
import { PageHeader, PageShell } from "@/components/app";
import { boothContext, requireOwner } from "@/lib/auth";
import { team } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { TeamManager } from "./team-manager";

export default async function Page() {
  const session = await requireOwner();
  const data = await withBooth(boothContext(session), async (tx) => ({ members: await team.listAccounts(tx), invites: await team.listActiveInvites(tx) }));
  return <PageShell><PageHeader eyebrow="B7" title="팀원 · 권한" description="운영 팀원을 초대하고 역할을 관리해요." /><TeamManager members={data.members} invites={data.invites} currentAccountId={session.accountId} /></PageShell>;
}
