"use client";
import { useActionState, useState } from "react";
import { Banner, Button, Checkbox, Input, Label } from "@/components/ui";
import { requestWithdrawalAction, type WithdrawalFormState } from "./actions";

export function WithdrawalForm({ boothName, accountEmail, isLastOwner }: { boothName: string; accountEmail: string; isLastOwner: boolean }) {
  const [state, action, pending] = useActionState<WithdrawalFormState, FormData>(requestWithdrawalAction, {});
  const [scope, setScope] = useState<"account" | "booth">(isLastOwner ? "booth" : "account");
  return <form action={action} className="mt-6 space-y-5 rounded-2xl border border-danger-line bg-white p-5">
    <input type="email" name="email" value={accountEmail} readOnly autoComplete="username" className="sr-only" tabIndex={-1} aria-hidden />
    {state.error && <Banner tone="danger">{state.error}</Banner>}
    <div><Label htmlFor="scope">삭제 범위</Label><select id="scope" name="scope" value={scope} onChange={(e) => setScope(e.target.value as "account" | "booth")} className="mt-2 h-11 w-full rounded-lg border px-3">
      {!isLastOwner && <option value="account">내 계정만 탈퇴</option>}<option value="booth">부스와 모든 데이터 삭제</option>
    </select></div>
    {scope === "booth" && <div><Label htmlFor="boothName">부스명 확인: {boothName}</Label><Input id="boothName" name="boothName" required /></div>}
    <div><Label htmlFor="password">현재 비밀번호</Label><Input id="password" name="password" type="password" autoComplete="current-password" required /></div>
    <div><Label htmlFor="confirmation">확인 문구</Label><Input id="confirmation" name="confirmation" placeholder="탈퇴" required /></div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">삭제 시점</legend>
      <label className="flex gap-2"><input type="radio" name="mode" value="grace" defaultChecked /> 7일 뒤 삭제 — 그 전에는 직접 복구 가능</label>
      <label className="flex gap-2 text-danger"><input type="radio" name="mode" value="immediate" /> 즉시 영구 삭제 — 복구 불가</label>
    </fieldset>
    <label className="flex items-start gap-2 text-sm"><Checkbox required name="acknowledge" /> 삭제 범위와 복구 가능 여부를 확인했습니다.</label>
    <Button type="submit" variant="danger" loading={pending} loadingText="확인 중">탈퇴 요청</Button>
  </form>;
}
