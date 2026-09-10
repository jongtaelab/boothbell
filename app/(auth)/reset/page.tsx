/**
 * A3. 비밀번호 재설정
 * 권한: guest
 * 명세: docs/07-screens.md 「A3」 · 목업: 부스벨-전체화면.html#s-A3Reset
 *
 * 04 §6.5 — 슈퍼어드민도 비밀번호를 바꿀 수 없다. **이게 유일한 복구 경로다.**
 * 링크 1회용 · 30분 · 성공하면 모든 세션을 끊는다 · 없는 이메일에도 같은 응답.
 */
import Link from "next/link";
import type { Metadata } from "next";
import { AuthShell } from "../_components/auth-shell";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "비밀번호 재설정" };

export default function Page() {
  return (
    <AuthShell code="A3" title="비밀번호 재설정"
      footer={<Link href="/login" className="font-semibold text-brand-700">로그인으로 돌아가기</Link>}>
      <ResetForm />
    </AuthShell>
  );
}
