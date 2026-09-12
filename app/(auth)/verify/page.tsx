import type { Metadata } from "next";
import { MailCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { AuthShell } from "../_components/auth-shell";
import { getSession } from "@/lib/auth";
import { VerifyEmail } from "./verify-email";

export const metadata: Metadata = { title: "이메일 확인 · 부스벨" };

export default async function Page() {
  const session = await getSession();
  if (session?.emailVerified) redirect("/app");
  return <AuthShell code="A4" title="이메일을 확인해 주세요"><div className="text-center"><div className="mx-auto flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-700"><MailCheck size={27} /></div><p className="mt-5 leading-relaxed text-ink-600">결제와 계정 복구에 사용할 이메일인지 먼저 확인합니다. 링크는 30분 동안 한 번만 사용할 수 있어요.</p><VerifyEmail /></div></AuthShell>;
}
