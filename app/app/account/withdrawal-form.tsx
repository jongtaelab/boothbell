"use client";
import { useActionState, useState } from "react";
import { Banner, Button, Checkbox, Input, Label } from "@/components/ui";
import { requestWithdrawalAction } from "./actions";

export function WithdrawalForm({ boothName, accountEmail, isLastOwner }: { boothName: string; accountEmail: string; isLastOwner: boolean }) {
  const [state, action, pending] = useActionState(requestWithdrawalAction, null);
  const [scope, setScope] = useState<"account" | "booth">(isLastOwner ? "booth" : "account");
  return <form action={action} className="mt-6 space-y-5 rounded-2xl border border-danger-line bg-white p-5">
    <input type="email" name="email" value={accountEmail} readOnly autoComplete="username" className="sr-only" tabIndex={-1} aria-hidden />
    {state?.ok === false && <Banner tone="danger">{state.error}</Banner>}
    <div><Label htmlFor="scope">삭제 범위</Label><select id="scope" name="scope" value={scope} onChange={(e) => setScope(e.target.value as "account" | "booth")} className="mt-2 h-11 w-full rounded-lg border px-3">
      {!isLastOwner && <option value="account">내 계정만 탈퇴</option>}<option value="booth">부스와 모든 데이터 삭제</option>
    </select></div>
    {scope === "booth" && <div><Label htmlFor="boothName">부스 이름 입력</Label><p className="mt-1 text-sm text-ink-500">확인을 위해 <strong className="text-ink-700">{boothName}</strong>을 그대로 입력해 주세요.</p><Input className="mt-2" id="boothName" name="boothName" required /></div>}
    <div><Label htmlFor="password">현재 비밀번호</Label><Input id="password" name="password" type="password" autoComplete="current-password" required /></div>
    <div><Label htmlFor="confirmation">확인 문구</Label><Input id="confirmation" name="confirmation" placeholder="탈퇴" required /></div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">삭제 시점</legend>
      <label className="flex min-h-12 items-center gap-3 rounded-lg border border-ink-200 px-3"><input className="size-5 accent-brand-700" type="radio" name="mode" value="grace" defaultChecked /> 7일 뒤 삭제 — 그 전에는 직접 복구 가능</label>
      <label className="flex min-h-12 items-center gap-3 rounded-lg border border-danger-line px-3 text-danger"><input className="size-5 accent-danger" type="radio" name="mode" value="immediate" /> 즉시 영구 삭제 — 복구 불가</label>
    </fieldset>
    <label className="flex items-start gap-2 text-sm"><Checkbox required name="acknowledge" /> 삭제 범위와 복구 가능 여부를 확인했습니다.</label>
    <Button type="submit" variant="danger" loading={pending} loadingText="확인 중">탈퇴 요청</Button>
  </form>;
}
