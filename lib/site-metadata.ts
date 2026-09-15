import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";

export const SITE_NAME = "부스벨";

/** `app/opengraph-image.png` — 파일 규칙은 openGraph 를 직접 쓴 하위 페이지에 이어지지 않아서 명시한다. */
export const SHARE_IMAGE = {
  url: "/opengraph-image.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: readFileSync(join(process.cwd(), "app/opengraph-image.alt.txt"), "utf8").trim(),
};

/**
 * 공유 미리보기용 페이지 메타데이터.
 * Next 는 openGraph 를 얕게 병합하므로(하위가 통째로 덮음) 페이지마다 공통 필드를 다시 넣는다.
 * 공유 제목에는 사이트 이름을 붙인다(title.template 은 openGraph 에 적용되지 않는다).
 */
export function publicPageMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  const shareTitle = `${title} · ${SITE_NAME}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      siteName: SITE_NAME,
      title: shareTitle,
      description,
      url: path,
      images: [SHARE_IMAGE],
    },
    twitter: { card: "summary_large_image", title: shareTitle, description, images: [SHARE_IMAGE] },
  };
}
