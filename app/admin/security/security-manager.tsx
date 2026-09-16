"use client";

import { useActionState, useState, useTransition } from "react";
import { Banner, Button, Card, Input, Label } from "@/components/ui";
import { useOperationDialog } from "@/components/app";
import { formatDate, formatTime } from "@/lib/format";
import { changePasswordAction, requestCodeAction, revokeSessionAction, rotateCodesAction } from "./actions";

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
    <ChangePassword />
    {operationDialog}
  </div>;
}

/** 메일로 코드를 받아 오는 버튼. 60초 안에 다시 누르면 서버가 새로 보내지 않는다. */
function CodeField({ purpose, id, hint }: { purpose: "rotate_recovery" | "change_password"; id: string; hint: string }) {
  const [sent, setSent] = useState(false);
  const [sending, startSending] = useTransition();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>메일로 받은 6자리 코드</Label>
      <div className="flex gap-2">
        <Input id={id} name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required aria-describedby={`${id}-hint`} />
        <Button type="button" variant="ghost" loading={sending} disabled={sending} onClick={() => startSending(async () => { await requestCodeAction(purpose); setSent(true); })}>
          코드 받기
        </Button>
      </div>
      <p id={`${id}-hint`} className="text-sm text-ink-600">{sent ? "관리자 이메일로 코드를 보냈습니다. 10분 동안 한 번만 쓸 수 있습니다." : hint}</p>
    </div>
  );
}

function RecoveryCodes() {
  const [state, action, pending] = useActionState(rotateCodesAction, null);
  const [hidden, setHidden] = useState(false);
  return <Card className="space-y-4 p-5"><h2 className="text-lg font-bold">복구 코드 재발급</h2>
    <p className="text-sm text-ink-600">새 코드를 발급하면 기존 복구 코드는 모두 폐기됩니다. 비밀번호와 관리자 이메일로 받은 코드가 필요합니다. 비밀번호를 바꾼 직후 24시간 동안은 재발급할 수 없습니다.</p>
    {state?.ok === false && <Banner tone="danger">{state.error}</Banner>}
    {state?.ok ? hidden ? <p role="status">코드를 숨겼습니다. 다시 표시할 수 없습니다.</p> : <div className="space-y-3">
      <p role="status" className="font-semibold">이 화면을 떠나면 다시 볼 수 없습니다. 안전한 장소에 저장하세요.</p>
      <ul className="grid gap-2 font-mono sm:grid-cols-2">{state.codes.map(code => <li key={code}>{code}</li>)}</ul>
      <Button type="button" onClick={() => setHidden(true)}>저장 완료 · 코드 숨기기</Button>
    </div> : <form action={action} className="space-y-4">
      <div><Label htmlFor="security-password">비밀번호</Label><Input id="security-password" name="password" type="password" autoComplete="current-password" maxLength={256} required /></div>
      <CodeField purpose="rotate_recovery" id="security-code" hint="'코드 받기' 를 누르면 관리자 이메일로 6자리 코드가 갑니다." />
      <Button type="submit" loading={pending}>기존 코드 폐기하고 10개 재발급</Button>
    </form>}
  </Card>;
}

/**
 * 비밀번호 변경 — 현재 비밀번호 + 메일 코드.
 * 비밀번호를 **잊었을 때** 되찾는 길은 화면에 없다. 소유자가 서버에서 CLI 로만 바꾼다 (결정 E3) —
 * 이메일 계정만 털려도 비밀번호는 바뀌지 않게 하려는 것이다.
 */
function ChangePassword() {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  return <Card className="space-y-4 p-5"><h2 className="text-lg font-bold">비밀번호 변경</h2>
    <p className="text-sm text-ink-600">바꾸면 지금 이 기기를 제외한 모든 관리자 세션이 로그아웃되고 알림 메일이 갑니다.</p>
    {state?.ok === false && <Banner tone="danger">{state.error}</Banner>}
    {state?.ok === true
      ? <p role="status" className="font-semibold">비밀번호를 바꿨습니다. 다른 기기는 모두 로그아웃되었습니다.</p>
      : <form action={action} className="space-y-4">
        <div><Label htmlFor="password-current">현재 비밀번호</Label><Input id="password-current" name="current" type="password" autoComplete="current-password" maxLength={256} required /></div>
        <div><Label htmlFor="password-next">새 비밀번호 (12자 이상)</Label><Input id="password-next" name="next" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></div>
        <CodeField purpose="change_password" id="password-code" hint="'코드 받기' 를 누르면 관리자 이메일로 6자리 코드가 갑니다." />
        <Button type="submit" loading={pending}>비밀번호 바꾸기</Button>
      </form>}
  </Card>;
}
