import type { Metadata, Viewport } from "next";
import { Toaster } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "부스벨", template: "%s · 부스벨" },
  description: "축제 부스를 위한 주문 키오스크. 손님이 태블릿에서 직접 주문하고, 부스 계좌로 바로 송금합니다.",
  applicationName: "부스벨",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // 키오스크는 손님이 확대해서 화면을 망가뜨리지 않아야 한다.
  // 단 접근성 때문에 완전히 막지는 않는다.
  maximumScale: 5,
  themeColor: "#1B4332",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        {children}
        <Toaster position="bottom-center" richColors={false} />
      </body>
    </html>
  );
}
