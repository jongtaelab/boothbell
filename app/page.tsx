import type { Metadata } from "next";
import { MarketingHomePage } from "@/components/marketing/home-page";
import "./home.css";

export const metadata: Metadata = {
  title: "대학 축제 부스 운영을 한 흐름으로",
  description:
    "손님 주문부터 입금 확인, 조리, 호출, 마감까지. 축제 부스 운영을 한 화면 흐름으로 정리하는 부스벨입니다.",
};

export default function Page() {
  return <MarketingHomePage />;
}
