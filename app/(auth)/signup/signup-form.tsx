"use client";
import { useActionState } from "react";
import { Banner, Button } from "@/components/ui";
import { signUpAction } from "../actions";
import { Field } from "../_components/field";
import { AffiliationFields } from "./affiliation-fields";

export function SignUpForm() {
  const [state, action, pending] = useActionState(signUpAction, null);
  const failed = state?.ok === false ? state : undefined;
  const err = (f: string) => (failed?.field === f ? failed.error : undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      {failed && !failed.field && <Banner tone="danger">{failed.error}</Banner>}
      <AffiliationFields
        defaults={failed}
        errors={{
          eventKind: err("eventKind"),
          school: err("schoolCode") ?? err("schoolName"),
          department: err("department"),
          eventName: err("eventName"),
        }}
      />
      <Field label="부스 이름" name="boothName" defaultValue={failed?.boothName} error={err("boothName")}
        placeholder="예) 컴공 떡볶이" maxLength={40} required autoComplete="organization" />
      <Field label="이메일" name="email" type="email" defaultValue={failed?.email} error={err("email")}
        required autoComplete="email" inputMode="email" />
      <Field label="비밀번호" name="password" type="password" error={err("password")}
        hint="10자 이상" minLength={10} maxLength={128} required autoComplete="new-password" />
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="만드는 중">
        가입하고 시작하기
      </Button>
    </form>
  );
}
