/** B3. 메뉴 관리 — staff+ 편집, 삭제만 owner. */
import { PageHeader, PageShell } from "@/components/app";
import { Banner } from "@/components/ui";
import { accountAccess, boothContext, requireAccount } from "@/lib/auth";
import { menu } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { authorize, isSharedReviewBooth } from "@/lib/policy";
import { MenuManager } from "./menu-manager";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "메뉴 관리" };

export default async function Page() {
  const session = await requireAccount();
  const items = await withBooth(boothContext(session), (tx) => menu.listForAdmin(tx));
  const readOnly = !authorize(accountAccess(session), "menu.write").allowed;
  return (
    <PageShell>
      <PageHeader title="메뉴 관리" description="품절은 저장 버튼 없이 바로 손님 화면에 반영돼요." />
      {readOnly && <Banner tone="warn" className="mb-4">현재 부스는 읽기 전용이라 메뉴를 바꿀 수 없어요.</Banner>}
      {!readOnly && isSharedReviewBooth(session.boothId) && <Banner tone="info" className="mb-4">심사용 공유 부스라 메뉴 삭제는 막혀 있어요. 수정·품절·순서 바꾸기는 해 볼 수 있어요.</Banner>}
      <MenuManager initialItems={items} canArchive={authorize(accountAccess(session), "menu.archive").allowed} readOnly={readOnly} />
    </PageShell>
  );
}
