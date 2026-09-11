import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { AuthShell } from "../_components/auth-shell";

export const metadata: Metadata = { title: "이메일 확인 · 부스벨" };

export default function Page() {
  return <AuthShell code="A4" title="이메일 확인은 나중에도 괜찮아요"><div className="text-center"><div className="mx-auto flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-700"><MailCheck size={27} /></div><p className="mt-5 leading-relaxed text-ink-600">축제 전날에도 바로 세팅할 수 있도록 가입 직후 이메일 인증을 강제하지 않습니다. 결제 기능을 열기 전에는 인증이 필요하며, 그때 계정 화면에서 안내합니다.</p><Link href="/app" className="mt-6 inline-flex h-12 items-center rounded-md bg-brand-700 px-5 font-semibold text-white">부스 세팅 계속하기</Link></div></AuthShell>;
}
