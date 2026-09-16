/**
 * A2. 로그인
 * 권한: guest
 * 명세: docs/07-screens.md 「A2」 · 목업: 부스벨-전체화면.html#s-A2Login
 *
 * 계정을 잠그지 않는다. 실패가 쌓이면 IP 기준으로 기다리게만 한다 (04 §7.2).
 * ★ 쿠키가 있다고 /app 으로 보내지 않는다 — 끊긴 쿠키로 무한 리다이렉트가 된다.
 * 2026-09-16 (D-092) — 실패 이유(없는 이메일·틀린 비밀번호·인증 안 된 계정)를 구분해 알려준다.
 */
import Link from "next/link";
import type { Metadata } from "next";
import { Banner } from "@/components/ui";
import { AuthShell } from "../_components/auth-shell";
import { LogInForm } from "./login-form";

export const metadata: Metadata = { title: "로그인" };

export default async function Page({ searchParams }: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const { next, reset } = await searchParams;
  return (
    <AuthShell title="로그인" current="login"
      footer={<>처음인가요? <Link href="/signup" className="font-semibold text-brand-700">부스 만들기</Link></>}>
      {reset === "1" && (
        <Banner tone="info" className="mb-4">비밀번호를 바꿨습니다. 새 비밀번호로 로그인해 주세요.</Banner>
      )}
      <LogInForm next={typeof next === "string" ? next : "/app"} />
      <p className="mt-4 text-center text-sm">
        <Link href="/reset" className="text-ink-500 underline-offset-2 hover:underline">비밀번호를 잊으셨나요?</Link>
      </p>
    </AuthShell>
  );
}
