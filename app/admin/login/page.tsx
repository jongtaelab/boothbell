import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { Banner, Card } from "@/components/ui";
import { adminConfigured, requireAdmin } from "@/lib/admin";
import { AdminLoginForm } from "./admin-login-form";

export const metadata: Metadata = { title: "관리자 로그인" };

export default async function Page() {
  if (await requireAdmin()) redirect("/admin");
  const configured = adminConfigured();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-950 px-4 py-10">
      <Card className="w-full max-w-[420px] p-6 sm:p-8">
        <div className="flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <LockKeyhole size={24} />
        </div>
        <p className="mt-6 text-xs font-bold text-brand-700">부스벨 운영</p>
        <h1 className="mt-1 text-2xl font-bold text-ink-900">관리자 로그인</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-600">
          부스 계정과 분리된 8시간 관리자 세션입니다. 비밀번호를 확인한 뒤 관리자 이메일로 6자리 코드를 보냅니다. 메일이
          막히면 1회용 복구 코드로 들어옵니다.
        </p>
        {configured ? (
          <AdminLoginForm />
        ) : (
          <Banner tone="warn" className="mt-6">
            관리자 환경변수가 설정되지 않아 로그인이 비활성화되어 있습니다.
          </Banner>
        )}
      </Card>
    </main>
  );
}
