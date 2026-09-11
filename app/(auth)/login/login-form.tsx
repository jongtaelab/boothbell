"use client";
import { useActionState } from "react";
import { Banner, Button } from "@/components/ui";
import { logInAction, type FormState } from "../actions";
import { Field } from "../_components/field";

export function LogInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(logInAction, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <Banner tone="danger">{state.error}</Banner>}
      <input type="hidden" name="next" value={next} />
      <Field label="이메일" name="email" type="email" defaultValue={state.email}
        required autoComplete="email" inputMode="email" />
      <Field label="비밀번호" name="password" type="password" maxLength={128} required autoComplete="current-password" />
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="확인 중">
        로그인
      </Button>
    </form>
  );
}
