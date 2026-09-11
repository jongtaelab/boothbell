"use client";

import { useActionState } from "react";
import { Banner, Button, Input, Label } from "@/components/ui";
import { adminLoginAction } from "./actions";

export function AdminLoginForm() { const [state, action, pending] = useActionState(adminLoginAction, {}); return <form action={action} className="mt-6 space-y-4">{state.error && <Banner tone="danger">{state.error}</Banner>}<div><Label htmlFor="admin-email">관리자 이메일</Label><Input id="admin-email" name="email" type="email" className="mt-2" autoComplete="username" required /></div><div><Label htmlFor="admin-password">비밀번호</Label><Input id="admin-password" name="password" type="password" className="mt-2" autoComplete="current-password" required /></div><div><Label htmlFor="admin-totp">6자리 인증 코드</Label><Input id="admin-totp" name="totp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className="mt-2 tnum tracking-[.2em]" autoComplete="one-time-code" required /></div><Button type="submit" size="lg" className="w-full" loading={pending} loadingText="확인하는 중">보안 로그인</Button></form>; }
