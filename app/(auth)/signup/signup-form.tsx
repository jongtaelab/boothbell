"use client";
/**
 * A1 가입 — 한 화면 두 단계 (2026-09-16 · D-092).
 *   ① 어디서 여는 부스인가요?(학교 검색 · D-093) · 부스 이름 · 이메일 · 비밀번호 → "인증 코드 받기"
 *   ② 메일로 받은 6자리 코드 → "가입 완료" (그때 부스·계정이 생긴다)
 *
 * ★ ① 의 입력값은 **상태로 쥔다(controlled).** React 19 는 action 이 끝나면 비제어 폼을 비운다 —
 *   그러면 "이메일 다시 입력" 이나 실패 뒤에 입력한 내용이 사라진다. 비밀번호도 되돌리지 않고 화면에만 남긴다.
 * ★ 입력한 게 있으면 나가기 전에 묻는다 (LeaveGuard). ② 단계도 가입이 끝나지 않았으니 묻는다.
 * ★ 소속 칸(AffiliationFields)은 자기 상태를 쥐고 hidden 값으로 폼에 싣는다. ② 단계에서 ① 폼은 숨길 뿐 지우지 않으므로
 *   "이메일 다시 입력" 으로 돌아와도 고른 학교가 그대로다.
 */
import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Banner, Button, Input } from "@/components/ui";
import {
  confirmSignUpAction, requestSignUpCodeAction, resendSignUpCodeAction, restartSignUpAction,
  type ConfirmSignUpState, type SignUpCodeState,
} from "../actions";
import { Field } from "../_components/field";
import { LeaveGuard } from "../_components/leave-guard";
import { PasswordField } from "../_components/password-field";
import { AffiliationFields } from "./affiliation-fields";

type Sent = { email: string; resendSeconds: number };
type Values = { boothName: string; email: string; password: string };
const EMPTY: Values = { boothName: "", email: "", password: "" };

export function SignUpForm() {
  const [sent, setSent] = useState<Sent | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [values, setValues] = useState<Values>(EMPTY);
  const [picked, setPicked] = useState(false);
  const dirty = picked || Object.values(values).some((v) => v.trim() !== "");
  const bind = (name: keyof Values) => ({
    name,
    value: values[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValues((prev) => ({ ...prev, [name]: e.target.value })),
  });
  const [state, action, pending] = useActionState(
    async (prev: SignUpCodeState | null, fd: FormData) => {
      const r = await requestSignUpCodeAction(prev, fd);
      if (r.ok) {
        setNotice(null);
        setSent({ email: r.email, resendSeconds: r.resendSeconds });
      }
      return r;
    },
    null,
  );
  const failed = state?.ok === false ? state : undefined;
  const err = (f: string) => (failed?.field === f ? failed.error : undefined);

  return (
    <>
      <LeaveGuard dirty={dirty} />
      <form
        action={action}
        hidden={sent !== null}
        className="space-y-4"
        noValidate
      >
        {notice && <Banner tone="danger">{notice}</Banner>}
        {failed && !failed.field && <Banner tone="danger">{failed.error}</Banner>}
        <AffiliationFields
          onPick={() => setPicked(true)}
          errors={{
            eventKind: err("eventKind"),
            school: err("schoolCode") ?? err("schoolName"),
            department: err("department"),
            eventName: err("eventName"),
          }}
        />
        <Field label="부스 이름" {...bind("boothName")} error={err("boothName")}
          placeholder="예) 컴공 떡볶이" maxLength={40} required autoComplete="organization" />
        <Field label="이메일" type="email" {...bind("email")} error={err("email")}
          hint="인증 코드를 이 주소로 보냅니다" required autoComplete="email" inputMode="email" />
        {failed?.emailTaken && (
          <p className="-mt-2 text-sm">
            <Link href="/login" className="font-semibold text-brand-700 underline-offset-2 hover:underline">로그인하러 가기</Link>
          </p>
        )}
        <PasswordField label="비밀번호" {...bind("password")} error={err("password")}
          hint="10자 이상" minLength={10} maxLength={128} required autoComplete="new-password" />
        <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="코드 보내는 중">
          인증 코드 받기
        </Button>
      </form>
      {sent && (
        <CodeStep
          email={sent.email}
          resendSeconds={sent.resendSeconds}
          onRestart={(message) => {
            setNotice(message);
            setSent(null);
          }}
        />
      )}
    </>
  );
}

function CodeStep({ email, resendSeconds, onRestart }: {
  email: string; resendSeconds: number; onRestart: (message: string | null) => void;
}) {
  const [state, action, pending] = useActionState(
    async (prev: ConfirmSignUpState | null, fd: FormData) => {
      const r = await confirmSignUpAction(prev, fd);
      if (r.ok === false && r.restart) onRestart(r.error);
      return r;
    },
    null,
  );
  const [left, setLeft] = useState(resendSeconds);
  const [resent, setResent] = useState(false);
  const [busy, startBusy] = useTransition();

  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  const failed = state?.ok === false && !state.restart ? state : undefined;
  return (
    <form action={action} className="space-y-4">
      <Banner tone="info">
        <p className="text-xs text-brand-700">인증 코드를 보낸 주소</p>
        <p className="break-all font-semibold text-ink-900">{email}</p>
        <p className="mt-1 text-sm text-ink-600">10분 안에 입력해 주세요. 메일이 안 보이면 스팸함도 확인해 주세요.</p>
      </Banner>
      {failed && <Banner tone="danger">{failed.error}</Banner>}
      {resent && !failed && <Banner tone="info">코드를 다시 보냈습니다. 가장 최근 메일의 코드를 입력해 주세요.</Banner>}
      <div className="space-y-1.5">
        <label htmlFor="f-code" className="block text-sm font-semibold text-ink-800">메일로 받은 6자리 코드</label>
        <Input
          id="f-code"
          name="code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          className="h-12 text-center text-xl tnum tracking-[.4em]"
          autoComplete="one-time-code"
          autoFocus
          required
        />
      </div>
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="확인 중" disabled={busy}>
        가입 완료
      </Button>
      <div className="grid grid-cols-2 gap-3">
        <Button
          type="button"
          variant="ghost"
          disabled={left > 0 || busy || pending}
          onClick={() =>
            startBusy(async () => {
              await resendSignUpCodeAction();
              setResent(true);
              setLeft(resendSeconds);
            })
          }
        >
          {left > 0 ? `다시 보내기 (${left}초)` : "코드 다시 보내기"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy || pending}
          onClick={() =>
            startBusy(async () => {
              await restartSignUpAction();
              onRestart(null);
            })
          }
        >
          이메일 다시 입력
        </Button>
      </div>
    </form>
  );
}
