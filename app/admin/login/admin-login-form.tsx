"use client";

import { useActionState, useState } from "react";
import { Banner, Button, Input, Label } from "@/components/ui";
import { adminLoginAction } from "./actions";

export function AdminLoginForm() {
  const [state, action, pending] = useActionState(adminLoginAction, null);
  const [recovery, setRecovery] = useState(false);
  return <form action={action} className="mt-6 space-y-4">
    {state?.ok === false && <Banner tone="danger">{state.error}</Banner>}
    <div><Label htmlFor="admin-email">관리자 이메일</Label><Input id="admin-email" name="email" type="email" className="mt-2" autoComplete="username" required /></div>
    <div><Label htmlFor="admin-password">비밀번호</Label><Input id="admin-password" name="password" type="password" className="mt-2" autoComplete="current-password" required /></div>
    {recovery ? <div>
      <Label htmlFor="admin-recovery">1회용 복구 코드</Label>
      <Input id="admin-recovery" name="recoveryCode" maxLength={40} className="mt-2 font-mono" autoComplete="off" required aria-describedby="recovery-help" />
      <p id="recovery-help" className="mt-2 text-sm text-ink-600">저장해 둔 복구 코드를 입력하세요. 사용한 코드는 폐기되며 기존 관리자 세션은 모두 로그아웃됩니다.</p>
    </div> : <div><Label htmlFor="admin-totp">6자리 인증 코드</Label><Input id="admin-totp" name="totp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className="mt-2 tnum tracking-[.2em]" autoComplete="one-time-code" required /></div>}
    <Button type="button" variant="ghost" disabled={pending} onClick={() => setRecovery(!recovery)}>{recovery ? "인증 앱 코드로 로그인" : "복구 코드로 로그인"}</Button>
    <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="확인하는 중">보안 로그인</Button>
  </form>;
}
