/** B3. 메뉴 관리 — staff+ 편집, 삭제만 owner. */
import { PageHeader, PageShell } from "@/components/app";
import { Banner } from "@/components/ui";
import { accountAccess, boothContext, requireAccount } from "@/lib/auth";
import { menu } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { authorize } from "@/lib/policy";
import { MenuManager } from "./menu-manager";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "메뉴 관리" };

export default async function Page() {
  const session = await requireAccount();
  const items = await withBooth(boothContext(session), (tx) => menu.listForAdmin(tx));
  const readOnly = !authorize(accountAccess(session), "menu.write").allowed;
  return (
    <PageShell>
      <PageHeader eyebrow="B3" title="메뉴 관리" description="품절은 저장 버튼 없이 바로 손님 화면에 반영돼요." />
      {readOnly && <Banner tone="warn" className="mb-4">현재 부스는 읽기 전용이라 메뉴를 바꿀 수 없어요.</Banner>}
      <MenuManager initialItems={items} isOwner={session.role === "owner"} readOnly={readOnly} />
    </PageShell>
  );
}
