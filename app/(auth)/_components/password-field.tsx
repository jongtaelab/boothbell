"use client";
/**
 * 비밀번호 칸 + 보기/숨기기 (2026-09-16 · D-092 U3·U7).
 * 확인 칸을 하나 더 두는 대신 입력한 값을 눈으로 확인하게 한다 — 가입 필드를 늘리지 않는다 (07 A1).
 * 토글 버튼은 48px 터치 영역 · aria-pressed 로 상태를 알린다.
 */
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui";

export function PasswordField({ label, name, error, hint, ...input }: {
  label: string; name: string; error?: string; hint?: string;
} & Omit<React.ComponentProps<"input">, "type">) {
  const [shown, setShown] = useState(false);
  const id = `f-${name}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-ink-800">{label}</label>
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          className="h-12 pr-12 text-[15px]"
          {...input}
        />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-pressed={shown}
          aria-label={shown ? "비밀번호 숨기기" : "비밀번호 보기"}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-ink-500 hover:text-ink-800"
        >
          {shown ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
        </button>
      </div>
      {error ? (
        <p id={`${id}-err`} className="text-[13px] text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-ink-500">{hint}</p>
      ) : null}
    </div>
  );
}
