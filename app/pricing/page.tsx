import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { MarketingHeader } from "@/components/marketing";

export const metadata: Metadata = { title: "요금제", description: "부스벨 첫 축제 파트너 프로그램과 요금 안내" };

export default function Page() {
  return (
    <><MarketingHeader /><main className="mx-auto max-w-[1000px] px-4 py-14 sm:px-6 sm:py-20"><div className="text-center"><p className="text-sm font-bold text-brand-700">요금 안내</p><h1 className="mt-3 text-4xl font-black text-ink-900 sm:text-5xl">가격도 운영 방식도 숨기지 않겠습니다.</h1><p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-ink-600">현재는 첫 축제 파트너 검증 단계입니다. 정식 유료 가격은 현장 검증 뒤 확정하며, 확정되지 않은 숫자를 먼저 약속하지 않습니다.</p></div><section className="mx-auto mt-12 max-w-[620px] rounded-2xl border-2 border-brand-700 bg-white p-6 shadow-md sm:p-8"><p className="text-sm font-bold text-brand-700">PHASE 1</p><h2 className="mt-2 text-3xl font-black text-ink-900">첫 축제 파트너</h2><p className="mt-3 text-lg font-semibold text-brand-700">선정 팀 무료 제공</p><ul className="mt-7 space-y-3">{["메뉴와 주문 수 제한 없음","주문·조리·호출 화면","계좌이체·현금 기록","완료 매출 리포트와 정산 CSV","현장 관찰과 사후 인터뷰로 함께 개선"].map((item) => <li key={item} className="flex gap-3"><Check size={20} className="shrink-0 text-brand-700" />{item}</li>)}</ul><Link href="/signup" className="mt-8 flex h-14 items-center justify-center rounded-md bg-brand-700 font-bold text-white">부스 계정 만들기</Link></section><div className="mt-10 rounded-xl bg-ink-50 p-5 text-sm leading-relaxed text-ink-600"><strong className="text-ink-900">문자 알림에 대하여</strong><p className="mt-2">문자 크레딧이 없거나 기능을 꺼도 주문은 정상 접수됩니다. 실제 발송 비용과 충전 방식은 유료 전환 전에 별도로 공개합니다.</p></div></main></>
  );
}
