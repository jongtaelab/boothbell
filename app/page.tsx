import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import Script from "next/script";

export const metadata: Metadata = {
  title: "대학 축제 부스를 위한 주문·호출 서비스",
  description:
    "손님은 직접 주문하고 부스 계좌로 바로 송금합니다. 운영자는 입금 확인부터 조리, 번호 호출까지 한 흐름에서 이어갑니다.",
};

const previewPath = join(
  process.cwd(),
  "claude/done/2026-09/2026-W37_(09.07-09.13)/2026-09-12_공개화면_디자인_리뉴얼/preview/home.html",
);
const previewSource = readFileSync(previewPath, "utf8");

function extract(pattern: RegExp, label: string) {
  const match = previewSource.match(pattern);
  if (!match?.[1]) throw new Error(`홈 미리보기에서 ${label}을 찾지 못했습니다.`);
  return match[1];
}

const previewStyles = `${extract(/<style>([\s\S]*?)<\/style>/, "스타일")}
button{letter-spacing:normal}`;
const previewMarkup = extract(/<body[^>]*>([\s\S]*?)<script>/, "본문").replace(
  /href="#" data-to="([^"]+)"/g,
  (source, destination: string) =>
    destination === "/terms" || destination === "/privacy"
      ? source
      : `href="${destination}"`,
);
const previewRuntime = extract(/<script>([\s\S]*?)<\/script>/, "동작 스크립트");

export default function Page() {
  return (
    <>
      <link rel="preconnect" href="https://cdn.jsdelivr.net" />
      <link
        rel="stylesheet"
        href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
      />
      <style dangerouslySetInnerHTML={{ __html: previewStyles }} />
      <div dangerouslySetInnerHTML={{ __html: previewMarkup }} />
      <Script id="boothbell-home-runtime" strategy="afterInteractive">
        {previewRuntime}
      </Script>
    </>
  );
}
