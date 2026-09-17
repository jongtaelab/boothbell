"use client";
import { useActionState, useState } from "react";
import {
  Banner,
  Button,
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import { requestWithdrawalAction } from "./actions";

export function WithdrawalForm({ boothName, accountEmail, isLastOwner }: { boothName: string; accountEmail: string; isLastOwner: boolean }) {
  const [state, action, pending] = useActionState(requestWithdrawalAction, null);
  const [scope, setScope] = useState<"account" | "booth">(isLastOwner ? "booth" : "account");
  return <form action={action} className="mt-6 space-y-6 rounded-2xl border border-danger-line bg-white p-5 sm:p-6">
    <input type="email" name="email" value={accountEmail} readOnly autoComplete="username" className="sr-only" tabIndex={-1} aria-hidden />
    {state?.ok === false && <Banner tone="danger">{state.error}</Banner>}
    <div className="space-y-2">
      <Label htmlFor="scope" className="leading-5">삭제 범위</Label>
      <Select name="scope" value={scope} onValueChange={(value) => setScope(value as "account" | "booth")}>
        <SelectTrigger id="scope" className="w-full rounded-xl border-ink-300 bg-white px-4 text-left text-base shadow-none data-[size=default]:h-12">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start" sideOffset={6} className="rounded-xl border-ink-200 p-1 shadow-lg">
          {!isLastOwner && <SelectItem value="account" className="min-h-11 rounded-lg px-3 pr-9 text-base">내 계정만 탈퇴</SelectItem>}
          <SelectItem value="booth" className="min-h-11 rounded-lg px-3 pr-9 text-base">부스와 모든 데이터 삭제</SelectItem>
        </SelectContent>
      </Select>
    </div>
    {scope === "booth" && <div className="space-y-2"><Label htmlFor="boothName" className="leading-5">부스 이름 입력</Label><p className="text-sm leading-relaxed text-ink-500">확인을 위해 <strong className="text-ink-700">{boothName}</strong>을 그대로 입력해 주세요.</p><Input className="h-12 rounded-xl px-4 shadow-none" id="boothName" name="boothName" required /></div>}
    <div className="space-y-2"><Label htmlFor="password" className="leading-5">현재 비밀번호</Label><Input className="h-12 rounded-xl px-4 shadow-none" id="password" name="password" type="password" autoComplete="current-password" required /></div>
    <div className="space-y-2"><Label htmlFor="confirmation" className="leading-5">확인 문구</Label><Input className="h-12 rounded-xl px-4 shadow-none" id="confirmation" name="confirmation" placeholder="탈퇴" required /></div>
    <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium leading-5">삭제 시점</legend>
      <label className="flex min-h-12 items-center gap-3 rounded-lg border border-ink-200 px-3"><input className="size-5 accent-brand-700" type="radio" name="mode" value="grace" defaultChecked /> 7일 뒤 삭제 — 그 전에는 직접 복구 가능</label>
      <label className="flex min-h-12 items-center gap-3 rounded-lg border border-danger-line px-3 text-danger"><input className="size-5 accent-danger" type="radio" name="mode" value="immediate" /> 즉시 영구 삭제 — 복구 불가</label>
    </fieldset>
    <label className="flex items-start gap-2 text-sm"><Checkbox required name="acknowledge" /> 삭제 범위와 복구 가능 여부를 확인했습니다.</label>
    <Button type="submit" variant="danger" loading={pending} loadingText="확인 중">탈퇴 요청</Button>
  </form>;
}
