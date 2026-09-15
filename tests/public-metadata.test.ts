import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { existsSync, readFileSync, statSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { metadata as rootMetadata } from "@/app/layout";
import { metadata as homeMetadata } from "@/app/page";
import { metadata as pricingMetadata } from "@/app/pricing/page";
import { metadata as demoMetadata } from "@/app/demo/page";
import { Pricing } from "@/components/marketing/home/pricing";
import { Hero } from "@/components/marketing/home/hero";

describe("공개 페이지 공유 미리보기", () => {
  it("루트에 절대 기준 주소와 기본 openGraph 가 있다", () => {
    expect(rootMetadata.metadataBase).toBeInstanceOf(URL);
    expect(rootMetadata.openGraph).toMatchObject({ siteName: "부스벨", locale: "ko_KR", type: "website" });
    expect(rootMetadata.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("메인·요금·데모는 제목·설명을 openGraph 에도 싣는다", () => {
    for (const [metadata, path] of [[homeMetadata, "/"], [pricingMetadata, "/pricing"], [demoMetadata, "/demo"]] as const) {
      expect(metadata.openGraph).toMatchObject({ title: `${metadata.title} · 부스벨`, description: metadata.description, url: path, siteName: "부스벨" });
      expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url: "/opengraph-image.png", width: 1200, height: 630 })]);
      expect(metadata.twitter).toMatchObject({ card: "summary_large_image" });
    }
    expect(String(pricingMetadata.description)).toContain("19,900원");
  });

  it("OG 이미지 파일은 8MB 이하 PNG 1200×630 이고 대체 문구가 있다", () => {
    const png = readFileSync("app/opengraph-image.png");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(statSync("app/opengraph-image.png").size).toBeLessThan(8 * 1024 * 1024);
    expect(existsSync("app/opengraph-image.alt.txt")).toBe(true);
    expect(readFileSync("app/opengraph-image.alt.txt", "utf8").trim().length).toBeGreaterThan(0);
  });
});

describe("공개 페이지 문구", () => {
  const pricing = renderToStaticMarkup(createElement(Pricing));

  it("요금 카드는 확정 가격·1일권 기준 비교·결제 준비 배지를 보이고 할인 표현을 쓰지 않는다", () => {
    for (const text of ["9,900원", "19,900원", "34,900원", "<s>29,700원</s>", "<s>49,500원</s>", "1일권 3장 기준", "1일권 5장 기준", "33% 절약", "29% 절약"]) {
      expect(pricing).toContain(text);
    }
    expect(pricing.match(/결제 오픈 준비 중/g)).toHaveLength(3);
    expect(pricing).not.toMatch(/정가|할인|특가|가격 미정|구성안/);
    expect(pricing).toContain('href="/demo"');
  });

  it("히어로에서 30초 데모로 갈 수 있다", () => {
    expect(renderToStaticMarkup(createElement(Hero))).toMatch(/href="\/demo"[^>]*>30초 체험하기</);
  });

  it("데모 화면에 내부 화면 코드가 없다", () => {
    const source = readFileSync("app/demo/page.tsx", "utf8");
    expect(source).not.toMatch(/\bP\d+\s*·/);
    expect(source).toContain("가입 없이 30초 체험");
  });
});
