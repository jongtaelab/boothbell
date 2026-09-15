"use client";

import { useActionState, useState, useTransition } from "react";
import { Banner, Button, Card, Input, Label } from "@/components/ui";
import { useOperationDialog } from "@/components/app";
import { formatDate, formatTime } from "@/lib/format";
import { revokeSessionAction, rotateCodesAction } from "./actions";

type Session = { id: string; createdAt: string; expiresAt: string; ip: string | null; userAgent: string | null };

export function SecurityManager({ sessions, currentId }: { sessions: Session[]; currentId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const { confirmOperation, operationDialog } = useOperationDialog(pending);
  async function revoke(id?: string) {
    if (!await confirmOperation(id ? "이 관리자 세션을 로그아웃할까요?" : "현재 기기를 제외한 모든 관리자 세션을 로그아웃할까요?")) return;
    startTransition(async () => { const result = await revokeSessionAction(id); setError(result.ok ? undefined : result.error); });
  }
  return <div className="space-y-6">
    {error && <Banner tone="danger">{error}</Banner>}
    <Card className="space-y-4 p-5"><h2 className="text-lg font-bold">로그인된 관리자 기기</h2>
      <Button type="button" variant="ghost" disabled={pending || sessions.length < 2} onClick={() => revoke()}>다른 기기 모두 로그아웃</Button>
      <ul className="divide-y divide-ink-100">{sessions.map(session => <li key={session.id} className="space-y-2 py-4">
        <p className="font-semibold">{session.id === currentId ? "현재 기기" : "다른 기기"}</p>
        <p className="break-words text-sm text-ink-600">{session.userAgent ?? "기기 정보 없음"} · {session.ip ?? "IP 정보 없음"}</p>
        <p className="text-sm text-ink-600">로그인 {formatDate(session.createdAt)} {formatTime(session.createdAt)} · 만료 {formatDate(session.expiresAt)} {formatTime(session.expiresAt)}</p>
        {session.id !== currentId && <Button type="button" variant="ghost" disabled={pending} onClick={() => revoke(session.id)}>로그아웃</Button>}
      </li>)}</ul>
    </Card>
    <RecoveryCodes />
    {operationDialog}
  </div>;
}

function RecoveryCodes() {
  const [state, action, pending] = useActionState(rotateCodesAction, null);
  const [hidden, setHidden] = useState(false);
  return <Card className="space-y-4 p-5"><h2 className="text-lg font-bold">복구 코드 재발급</h2>
    <p className="text-sm text-ink-600">새 코드를 발급하면 기존 복구 코드는 모두 폐기됩니다. 비밀번호와 아직 사용하지 않은 인증 앱 코드가 필요합니다.</p>
    {state?.ok === false && <Banner tone="danger">{state.error}</Banner>}
    {state?.ok ? hidden ? <p role="status">코드를 숨겼습니다. 다시 표시할 수 없습니다.</p> : <div className="space-y-3">
      <p role="status" className="font-semibold">이 화면을 떠나면 다시 볼 수 없습니다. 안전한 장소에 저장하세요.</p>
      <ul className="grid gap-2 font-mono sm:grid-cols-2">{state.codes.map(code => <li key={code}>{code}</li>)}</ul>
      <Button type="button" onClick={() => setHidden(true)}>저장 완료 · 코드 숨기기</Button>
    </div> : <form action={action} className="space-y-4">
      <div><Label htmlFor="security-password">비밀번호</Label><Input id="security-password" name="password" type="password" autoComplete="current-password" maxLength={256} required /></div>
      <div><Label htmlFor="security-totp">새로운 6자리 인증 코드</Label><Input id="security-totp" name="totp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required /></div>
      <Button type="submit" loading={pending}>기존 코드 폐기하고 10개 재발급</Button>
    </form>}
  </Card>;
}
