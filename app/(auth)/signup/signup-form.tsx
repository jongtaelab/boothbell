"use client";
import { useActionState } from "react";
import { Banner, Button } from "@/components/ui";
import { signUpAction, type FormState } from "../actions";
import { Field } from "../_components/field";

export function SignUpForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signUpAction, {});
  const err = (f: string) => (state.field === f ? state.error : undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && !state.field && <Banner tone="danger">{state.error}</Banner>}
      <Field label="부스 이름" name="boothName" defaultValue={state.boothName} error={err("boothName")}
        placeholder="예) 컴공 떡볶이" maxLength={40} required autoComplete="organization" />
      <Field label="이메일" name="email" type="email" defaultValue={state.email} error={err("email")}
        required autoComplete="email" inputMode="email" />
      <Field label="비밀번호" name="password" type="password" error={err("password")}
        hint="10자 이상" minLength={10} maxLength={128} required autoComplete="new-password" />
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="만드는 중">
        가입하고 시작하기
      </Button>
    </form>
  );
}
