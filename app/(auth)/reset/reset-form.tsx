"use client";
/**
 * A3 — 한 화면에서 두 가지.
 *   주소에 #t=<토큰> 이 없으면 → 이메일을 받아 링크를 보낸다
 *   있으면                    → 새 비밀번호를 받는다
 *
 * ★ 토큰은 `#` 뒤에 있어서 서버로 전송되지 않는다 (요청 로그·Referer 에 안 남는다).
 *   읽자마자 주소창에서 지운다 — 화면 공유·방문 기록에 남지 않게.
 */
import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Banner, Button } from "@/components/ui";
import { requestResetAction, resetAction, type FormState } from "../actions";
import { Field } from "../_components/field";

function readTokenFromHash(): string | null {
  const t = new URLSearchParams(window.location.hash.slice(1)).get("t");
  if (t) history.replaceState(null, "", window.location.pathname);
  return t;
}

export function ResetForm() {
  // undefined = 아직 주소를 안 읽음 (서버 렌더) · null = 토큰 없음
  const [token, setToken] = useState<string | null | undefined>(undefined);
  // ★ 주소는 **한 번만** 읽는다. 읽자마자 주소창에서 지우기 때문에 두 번째 읽기는 늘 빈 값이다.
  //   React 는 effect 를 두 번 돌릴 수 있다 (개발 모드 Strict Mode 는 항상 두 번).
  //   ref 에 담아두지 않으면 두 번째 실행이 "토큰 없음" 으로 덮어써서
  //   메일 링크를 눌러도 이메일 입력 화면이 뜬다. (2026.09.10 실제 메일로 발견)
  const captured = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (captured.current === undefined) captured.current = readTokenFromHash();
    setToken(captured.current);
  }, []);

  if (token === undefined) return <div className="h-40" aria-busy />;
  return token ? <NewPasswordForm token={token} /> : <RequestForm />;
}

function RequestForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestResetAction, {});
  if (state.done && state.email) {
    return (
      <div className="space-y-4">
        <Banner tone="info">
          <p>{state.done}</p>
          <p className="mt-2 text-xs text-brand-700">입력한 이메일</p>
          <p className="break-all font-semibold text-ink-900">{state.email}</p>
        </Banner>
        <p className="text-sm leading-relaxed text-ink-600">
          메일이 오지 않으면 위 주소의 철자와 스팸함을 확인해 주세요.
          주소가 다르면 다시 입력하고, 아직 가입하지 않았다면 새로 가입할 수 있습니다.
        </p>
        <form action={action}>
          <input type="hidden" name="email" value={state.email} />
          <Button type="submit" size="lg" variant="outline" className="w-full"
            loading={pending} loadingText="다시 보내는 중">
            같은 주소로 다시 보내기
          </Button>
        </form>
        <div className="grid gap-3 sm:grid-cols-2">
          <a href="/reset"
            className="inline-flex h-12 items-center justify-center rounded-md border border-ink-200 bg-white px-4 text-[15px] font-semibold text-ink-800 transition-colors hover:border-ink-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
            이메일 다시 입력
          </a>
          <Link href="/signup"
            className="inline-flex h-12 items-center justify-center rounded-md border border-ink-200 bg-white px-4 text-[15px] font-semibold text-brand-700 transition-colors hover:border-brand-200 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
            회원가입하기
          </Link>
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4" noValidate>
      <p className="text-sm leading-relaxed text-ink-600">
        가입한 이메일을 적어 주세요. 새 비밀번호를 정할 수 있는 링크를 보내드립니다.
      </p>
      <Field label="이메일" name="email" type="email" defaultValue={state.email}
        error={state.field === "email" ? state.error : undefined}
        required autoComplete="email" inputMode="email" />
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="보내는 중">
        재설정 링크 받기
      </Button>
    </form>
  );
}

function NewPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resetAction, {});
  const linkDead = state.error && state.field !== "password";
  if (linkDead) {
    return (
      <div className="space-y-4">
        <Banner tone="danger">{state.error}</Banner>
        {/* 같은 주소라 Link 로는 폼 상태가 안 풀린다 — 새로 불러온다 */}
        <a href="/reset" className="block text-center text-sm font-semibold text-brand-700">다시 요청하기</a>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <Field label="새 비밀번호" name="password" type="password" hint="10자 이상"
        error={state.field === "password" ? state.error : undefined}
        minLength={10} maxLength={128} required autoComplete="new-password" />
      <p className="text-[13px] text-ink-500">바꾸면 로그인된 모든 기기에서 로그아웃됩니다.</p>
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="바꾸는 중">
        비밀번호 바꾸기
      </Button>
    </form>
  );
}
