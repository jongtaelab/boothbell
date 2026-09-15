import type { Metadata } from "next";
import { MarketingHeader } from "@/components/marketing";
import { publicPageMetadata } from "@/lib/site-metadata";
import { DemoExperience } from "./demo-experience";

export const metadata: Metadata = publicPageMetadata({
  title: "30초 데모",
  description: "가입 없이 손님 주문과 운영자 처리 흐름을 직접 체험해 보세요.",
  path: "/demo",
});

export default function Page() {
  return (
    <><MarketingHeader /><main className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6 sm:py-14"><div className="mb-9 text-center"><p className="text-sm font-bold text-brand-700">가입 없이 30초 체험</p><h1 className="mt-2 text-4xl font-black text-ink-900">손님 주문과 운영 화면을 같이 보세요.</h1><p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-ink-600">실제 계좌·문자·데이터베이스를 쓰지 않는 안전한 데모입니다. 안내대로 네 번 눌러 전체 흐름을 확인해 보세요.</p></div><DemoExperience /></main></>
  );
}
