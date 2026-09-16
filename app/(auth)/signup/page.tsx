/**
 * A1. 회원가입
 * 권한: guest
 * 명세: docs/07-screens.md 「A1」 · 목업: 부스벨-전체화면.html#s-A1Signup
 *
 * 2026-09-16 (D-092) — 이메일 6자리 코드를 맞혀야 부스 1개 + owner 계정 1개가 생긴다.
 * 인증 안 된 계정이 생기지 않으므로 이메일 인증 화면(A4)이 없다.
 * 필수 입력은 "어디서 여는 부스인가" 선택 1 + 학교 검색 1 까지만 늘린다 (D-093) — 축제 전날 밤에 가입하는 사람이 주 타깃이다.
 */
import Link from "next/link";
import type { Metadata } from "next";
import { AuthShell } from "../_components/auth-shell";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "가입" };

export default function Page() {
  return (
    <AuthShell title="부스 만들기" current="signup"
      description="이메일 인증까지 1분이면 끝나요."
      footer={<>이미 계정이 있나요? <Link href="/login" className="font-semibold text-brand-700">로그인</Link></>}>
      <SignUpForm />
    </AuthShell>
  );
}
