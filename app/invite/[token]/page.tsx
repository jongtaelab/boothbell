import Link from "next/link";
import { Card } from "@/components/ui";
import { resolveInvite } from "@/lib/team";
import { InviteForm } from "./invite-form";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "팀 초대" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await resolveInvite(token);
  return <main className="flex min-h-dvh items-center justify-center bg-ink-50 px-4 py-10"><Card className="w-full max-w-[420px] p-6 sm:p-8"><Link href="/" className="text-sm font-bold text-brand-700">부스벨</Link>{invite ? <><p className="mt-6 text-sm font-semibold text-brand-700">팀 초대</p><h1 className="mt-1 text-2xl font-bold text-ink-900">{invite.boothName}에 참여해요</h1><p className="mt-2 text-sm text-ink-600">운영 역할로 주문·조리·메뉴·마감을 함께 관리할 수 있습니다.</p><InviteForm token={token} email={invite.email} /></> : <div className="py-10 text-center"><h1 className="text-2xl font-bold text-ink-900">사용할 수 없는 초대예요</h1><p className="mt-3 text-ink-600">24시간이 지났거나 이미 사용된 링크입니다. 부스 주인에게 새 링크를 요청해 주세요.</p><Link href="/login" className="mt-6 inline-flex h-12 items-center rounded-md bg-brand-700 px-5 font-semibold text-white">로그인으로</Link></div>}</Card></main>;
}
