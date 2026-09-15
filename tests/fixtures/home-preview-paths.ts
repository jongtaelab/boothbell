/**
 * 검토용 홈 HTML(tests/fixtures/home-v3.html)의 경로 변환 — 생성기와 계약 테스트가 같은 규칙을 쓴다.
 * fixture 파일 위치(tests/fixtures/)에서 public/ 까지의 상대 경로다.
 */
export const PREVIEW_PUBLIC = '../../public/';

export function toPreviewMarkup(markup: string): string {
  return markup
    .replaceAll('/brand/', `${PREVIEW_PUBLIC}brand/`)
    .replaceAll('/illustrations/food/', `${PREVIEW_PUBLIC}illustrations/food/`)
    .replace(/href="\/(login|signup|pricing)([^"]*)"/g, 'href="http://127.0.0.1:3004/$1$2"');
}
