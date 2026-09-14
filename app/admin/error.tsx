"use client";
import Link from "next/link";
import { Button, Card } from "@/components/ui";

/** 슈퍼어드민 화면 오류. 고권한 명령은 재시도 전에 감사 로그로 반영 여부를 확인한다. */
export default function AdminError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className="flex min-h-[60dvh] items-center justify-center p-5">
      <Card className="w-full max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-ink-900">관리자 화면을 불러오지 못했어요</h1>
        <p className="mt-3 text-ink-600">부스 정지·이용권 조정을 하던 중이었다면 감사 로그에서 반영 여부를 먼저 확인해 주세요.</p>
        <Button className="mt-6 w-full" onClick={retry}>
          다시 시도
        </Button>
        <Link href="/admin/audit" className="mt-3 flex min-h-12 items-center justify-center font-semibold text-brand-700">
          감사 로그로
        </Link>
      </Card>
    </main>
  );
}
