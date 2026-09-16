"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Banner, Button, Input, Label } from "@/components/ui";
import { adminCodeAction, adminLoginAction, adminLoginRestartAction, adminResendCodeAction } from "./actions";

/**
 * 관리자 로그인 — 2단계 (2026-09-16).
 *   1단계 이메일 + 비밀번호 (또는 복구 코드)
 *   2단계 메일로 받은 6자리 코드
 * 단계는 서버 응답(stage)이 정한다. 새로고침하면 1단계로 돌아가고, 쿠키의 challenge 는 그대로 살아 있다.
 */
export function AdminLoginForm() {
  const [state, action, pending] = useActionState(adminLoginAction, null);
  const [codeState, codeAction, codePending] = useActionState(adminCodeAction, null);
  const [recovery, setRecovery] = useState(false);
  const stage = state?.ok === true ? state.stage : null;

  if (stage === "code") {
    return (
      <CodeStep action={codeAction} pending={codePending} error={codeState?.ok === false ? codeState.error : null} />
    );
  }
  return (
    <form action={action} className="mt-6 space-y-4">
      {state?.ok === false && <Banner tone="danger">{state.error}</Banner>}
      <div>
        <Label htmlFor="admin-email">관리자 이메일</Label>
        <Input id="admin-email" name="email" type="email" className="mt-2" autoComplete="username" required />
      </div>
      <div>
        <Label htmlFor="admin-password">비밀번호</Label>
        <Input
          id="admin-password"
          name="password"
          type="password"
          className="mt-2"
          autoComplete="current-password"
          required
        />
      </div>
      {recovery && (
        <div>
          <Label htmlFor="admin-recovery">1회용 복구 코드</Label>
          <Input
            id="admin-recovery"
            name="recoveryCode"
            maxLength={40}
            className="mt-2 font-mono"
            autoComplete="off"
            required
            aria-describedby="recovery-help"
          />
          <p id="recovery-help" className="mt-2 text-sm text-ink-600">
            메일이 오지 않을 때 쓰는 비상구입니다. 사용한 코드는 폐기되며 기존 관리자 세션은 모두 로그아웃됩니다.
          </p>
        </div>
      )}
      <Button type="button" variant="ghost" disabled={pending} onClick={() => setRecovery(!recovery)}>
        {recovery ? "이메일 코드로 로그인" : "복구 코드로 로그인"}
      </Button>
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="확인하는 중">
        {recovery ? "보안 로그인" : "인증 코드 받기"}
      </Button>
    </form>
  );
}

const RESEND_SECONDS = 60;

function CodeStep({
  action,
  pending,
  error,
}: {
  action: (data: FormData) => void;
  pending: boolean;
  error: string | null;
}) {
  const [left, setLeft] = useState(RESEND_SECONDS);
  const [sent, setSent] = useState(false);
  const [resending, startResend] = useTransition();

  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  return (
    <form action={action} className="mt-6 space-y-4">
      {error && <Banner tone="danger">{error}</Banner>}
      {sent && <Banner tone="info">코드를 다시 보냈습니다. 메일함을 확인해 주세요.</Banner>}
      <div>
        <Label htmlFor="admin-code">메일로 받은 6자리 코드</Label>
        <Input
          id="admin-code"
          name="code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          className="mt-2 tnum tracking-[.2em]"
          autoComplete="one-time-code"
          autoFocus
          required
          aria-describedby="code-help"
        />
        <p id="code-help" className="mt-2 text-sm text-ink-600">
          관리자 이메일로 보낸 코드를 입력하세요. 10분 동안 한 번만 쓸 수 있습니다.
        </p>
      </div>
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="확인하는 중">
        보안 로그인
      </Button>
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          disabled={left > 0 || resending}
          onClick={() =>
            startResend(async () => {
              await adminResendCodeAction();
              setSent(true);
              setLeft(RESEND_SECONDS);
            })
          }
        >
          {left > 0 ? `다시 보내기 (${left}초)` : "코드 다시 보내기"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() =>
            startResend(async () => {
              await adminLoginRestartAction();
              window.location.reload();
            })
          }
        >
          처음부터
        </Button>
      </div>
    </form>
  );
}
