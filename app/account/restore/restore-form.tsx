"use client";
import { useActionState } from "react";
import { Banner, Button, Input, Label } from "@/components/ui";
import { restoreAction, type RestoreState } from "./actions";
export function RestoreForm() {
  const [state, action, pending] = useActionState<RestoreState, FormData>(restoreAction, {});
  return <form action={action} className="mt-6 space-y-4">{state.error && <Banner tone="danger">{state.error}</Banner>}<div><Label htmlFor="password">현재 비밀번호</Label><Input id="password" name="password" type="password" required autoComplete="current-password" /></div><Button type="submit" loading={pending} loadingText="복구 중">탈퇴 취소하고 복구</Button></form>;
}
