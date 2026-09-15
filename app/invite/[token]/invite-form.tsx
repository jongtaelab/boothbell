"use client";

import { useActionState } from "react";
import { Banner, Button, Input, Label } from "@/components/ui";
import { acceptInviteAction } from "./actions";

export function InviteForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState(acceptInviteAction, null);
  return <form action={action} className="mt-6 space-y-4"><input type="hidden" name="token" value={token} />{state?.ok === false && <Banner tone="danger">{state.error}</Banner>}<div><Label htmlFor="invite-email">이메일</Label><Input id="invite-email" name="email" type="email" className="mt-2" value={email} readOnly autoComplete="username" /></div><div><Label htmlFor="invite-name">이름</Label><Input id="invite-name" name="name" className="mt-2" maxLength={40} autoComplete="name" required autoFocus /></div><div><Label htmlFor="invite-password">비밀번호</Label><Input id="invite-password" name="password" type="password" className="mt-2" minLength={10} maxLength={128} autoComplete="new-password" required /><p className="mt-2 text-sm text-ink-500">10자 이상 입력해 주세요.</p></div><Button type="submit" size="lg" className="w-full" loading={pending} loadingText="참여하는 중">팀에 참여하기</Button></form>;
}
