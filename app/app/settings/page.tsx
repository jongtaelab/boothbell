/**
 * B4. 부스 설정
 * 권한: owner
 * 명세: docs/07-screens.md 「B4」 · 목업: 부스벨-전체화면.html#s-B4Settings
 *
 * TODO 구현
 */
import { requireOwner } from "@/lib/auth";

export default async function Page() {
  // owner 전용 — 계좌·기기는 대표만 (04 §2). 화면을 숨기는 것만으로는 권한이 아니다.
  await requireOwner();
  return (
    <main className="mx-auto max-w-[560px] p-6">
      <p className="text-xs font-bold tracking-wide text-brand-700">B4</p>
      <h1 className="mt-2 text-2xl font-bold text-ink-900">부스 설정</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-500">
        아직 만들지 않았습니다. 명세는 <code className="rounded bg-ink-50 px-1.5 py-0.5 text-[13px]">docs/07-screens.md</code> 의
        「B4」 항목, 화면은 목업의 <code className="rounded bg-ink-50 px-1.5 py-0.5 text-[13px]">B4Settings</code> 를 보세요.
      </p>
      <p className="mt-2 text-[13px] text-ink-400">권한 · owner</p>
    </main>
  );
}
