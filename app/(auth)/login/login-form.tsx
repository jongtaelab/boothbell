"use client";
/**
 * A2 로그인 폼 — 실패 이유마다 다음 행동을 붙인다 (2026-09-16 · D-092).
 *   없는 이메일      → 이메일 칸 오류 + [가입하기]
 *   틀린 비밀번호    → 비밀번호 칸 오류 + 비밀번호 찾기
 *   인증 안 된 계정  → 안내 + [다시 가입하기] (예전 방식 가입 · 다시 가입하면 정리된다)
 */
import { useActionState } from "react";
import Link from "next/link";
import { Banner, Button } from "@/components/ui";
import { logInAction } from "../actions";
import { Field } from "../_components/field";
import { PasswordField } from "../_components/password-field";

export function LogInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(logInAction, null);
  const failed = state?.ok === false ? state : undefined;
  const reason = failed?.reason;
  const fieldError = (f: string) => (failed?.field === f ? failed.error : undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      {failed && !failed.field && (
        <Banner tone="danger">
          <p>{failed.error}</p>
          {reason === "unverified_owner" && (
            <Link href="/signup" className="mt-2 inline-block font-semibold underline underline-offset-2">다시 가입하기</Link>
          )}
        </Banner>
      )}
      <input type="hidden" name="next" value={next} />
      <Field label="이메일" name="email" type="email" defaultValue={failed?.email} error={fieldError("email")}
        required autoComplete="email" inputMode="email" />
      {reason === "no_account" && failed?.email && (
        <p className="-mt-2 text-sm text-ink-600">
          처음이라면{" "}
          <Link href="/signup" className="font-semibold text-brand-700 underline-offset-2 hover:underline">가입하기</Link>
        </p>
      )}
      <PasswordField label="비밀번호" name="password" maxLength={128} required autoComplete="current-password"
        error={fieldError("password")} />
      {reason === "wrong_password" && (
        <p className="-mt-2 text-sm">
          <Link href="/reset" className="font-semibold text-brand-700 underline-offset-2 hover:underline">비밀번호를 잊으셨나요?</Link>
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="확인 중">
        로그인
      </Button>
    </form>
  );
}
