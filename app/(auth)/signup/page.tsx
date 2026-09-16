/**
 * A1. 회원가입
 * 권한: guest
 * 명세: docs/07-screens.md 「A1」 · 목업: 부스벨-전체화면.html#s-A1Signup
 *
 * 부스 1개 + owner 계정 1개가 생긴다. 이메일 인증은 가입 뒤 `/app` 들어가기 전에 받는다 (2026.09.13).
 * 필수 입력은 "어디서 여는 부스인가" 선택 1 + 학교 검색 1 까지만 늘린다 (D-093) — 축제 전날 밤에 가입하는 사람이 주 타깃이다.
 */
import Link from "next/link";
import type { Metadata } from "next";
import { AuthShell } from "../_components/auth-shell";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "가입" };

export default function Page() {
  return (
    <AuthShell code="A1" title="부스 만들기"
      footer={<>이미 계정이 있나요? <Link href="/login" className="font-semibold text-brand-700">로그인</Link></>}>
      <SignUpForm />
    </AuthShell>
  );
}
