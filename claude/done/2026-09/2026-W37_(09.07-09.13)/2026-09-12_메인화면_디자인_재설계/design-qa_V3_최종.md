# Design QA — 메인 V3 최종 적용

> 2026-09-15 저장소 루트 `design-qa.md` 에서 이 폴더로 옮겼다 (구조 개선 W0-8 · 운영 검증 폴더 S2-4). 내용은 그대로다.
> 옮긴 시점에는 이 폴더가 `in-progress/` 에 있었고, 같은 날 폴더가 done 으로 이동해 병합 때 여기로 들어왔다 — 이 작업의 산출물을 제자리에 둔 것이고 기존 아카이브 파일은 고치지 않았다.

- source visual truth: `claude/in-progress/2026-09-12_메인화면_디자인_재설계/preview/home-v3.html`
- implementation URL: `http://127.0.0.1:3005/`
- implementation: `components/marketing/home/`
- verified: 2026-09-13, production build

## 결과

- 1280×720: 기능 제목과 설명 고정, 전체 탭 이름, 좌우 흐림 전환, 직접 결제 곡선, 준비 카드 마지막 퇴장 확인.
- 375×812: 기능 화면 5개와 준비 카드 3개가 문서 순서대로 나열되고 가로 넘침 0px.
- 탭 클릭·방향키 이동과 FAQ 펼침 정상.
- 프로덕션 브라우저 warning/error 0개.
- P0/P1/P2/P3 발견 사항 없음.

## 검증

- `npm run typecheck`: 통과
- `npx vitest run tests/home-contract.test.ts tests/setup-scroll.test.ts`: 8개 통과
- `npm run build -- --webpack`: 통과
- `npm run verify`: 201개 통과, 9개 건너뜀, 인증 실 DB 테스트 9개 실패. 개발 DB에 `booth.suspended_from` 컬럼이 없는 기존 스키마 불일치이며 홈 변경과 무관하다.

세부 비교와 수정 이력은 `claude/in-progress/2026-09-12_메인화면_디자인_재설계/preview/design-qa.md`에 기록했다.

final result: passed with unrelated database verification limitation

---

# Design QA — 부스벨 P1 홈

## 비교 대상

- source visual truth path: `claude/in-progress/2026-09-11_공개화면_디자인_리뉴얼/preview/home.html`
- source URL: `http://127.0.0.1:8765/preview/home.html`
- implementation URL: `http://127.0.0.1:3000/`
- implementation screenshot path: 인앱 브라우저 검증 캡처(탭 18·19·21·23). 이 브라우저 캡처 API는 파일 경로를 내보내지 않아 비교 출력에 원본과 구현을 함께 첨부했다.
- capture density: source/implementation 모두 DPR 1
- state: 비로그인 공개 홈, 밝은 테마, 기본 모션 설정

## Full-view comparison evidence

| CSS viewport | source pixels/document | implementation pixels/document | evidence |
|--------------|------------------------|--------------------------------|----------|
| 1440×900 | 뷰포트 1440×900 · 문서 1440×17732 | 뷰포트 1440×900 · 문서 1440×17732 | 히어로 캡처를 같은 출력에서 비교. 16개 주요 셀렉터의 위치·크기·핵심 computed style가 전부 동일 |
| 834×1112 | 뷰포트 834×1112 · 문서 834×19297 | 뷰포트 834×1112 · 문서 834×19297 | 히어로 제목 770×117.42, 위치 x32/y222.40까지 동일. 가로 넘침 0 |
| 375×812 | 뷰포트 375×812 · 문서 375×23552 | 뷰포트 375×812 · 문서 375×23552 | 모바일 히어로·요금 첫 카드·메뉴 열림 캡처를 같은 출력에서 비교. 가로 넘침 0 |

브라우저의 source/implementation 캡처를 각각 따로 판단하지 않고, 매 비교마다 같은 뷰포트와 같은 상태의 두 이미지를 한 도구 출력에 함께 배치했다. 구현 캡처의 Next.js 개발 도구 아이콘만 개발 모드 고정 UI로 추가되며 프로덕션에는 없다.

## Focused region comparison evidence

- M2 흐름: `#flow` 첫 진입에서 scrollY 2674, `motion pinned`, 01 단계와 첫 장면 활성 상태 일치. 마지막으로 빠르게 이동한 상태에서도 04 단계와 이전 3개 장면의 `is-past` 계산이 일치했다.
- M4 기능: 양쪽에서 `마감` 탭을 선택해 선택 인덱스 4, 표시 패널 4, 설명 문구가 동일함을 확인했다.
- M6 전문성·후기: `#proof`의 14개 reveal이 같은 위치에서 표시되고 화면 배치가 일치했다.
- M8 FAQ: `입금 확인은 자동으로 되나요?`를 추가로 열어 14개 details의 open 배열과 답변 내용이 동일함을 확인했다.
- 모바일 메뉴: `aria-expanded=true`, `mobile-nav open`, 링크 5개와 화면 배치가 동일했다.
- 설계 노트: `show-notes`, `aria-pressed=true`, 11개 노트 표시 상태가 동일했다.
- CTA: 구현의 첫 `/demo` 링크를 클릭해 `http://127.0.0.1:3000/demo`, 제목 `30초 데모 · 부스벨`, H1 `손님 주문과 운영 화면을 같이 보세요.`를 확인했다.
- 브라우저 로그: 데스크톱과 모바일 모두 warning/error 0개.

## Required fidelity surfaces

- Fonts and typography: 같은 Pretendard Variable URL·fallback·크기·굵기·행간·줄바꿈을 사용한다. 전역 초기화가 버튼 자간에 만든 유일한 1.28px 폭 차이는 `letter-spacing: normal`로 승인 HTML과 맞췄다.
- Spacing and layout rhythm: 섹션 전체 높이, 좌우 여백, 고정 헤더, 히어로, M2 고정 장면, M5 카드 스택, 요금 카드, 푸터 치수가 같다.
- Colors and visual tokens: 승인 HTML의 CSS 토큰과 그라디언트, 불투명도, 테두리, 그림자 값을 그대로 사용한다.
- Image quality and asset fidelity: 승인 HTML 안의 제품 장면과 장식 SVG를 별도 근사 자산으로 다시 그리지 않고 원본 마크업을 그대로 사용한다. 따라서 대상 대비 누락·크롭·압축 차이가 없다.
- Copy and content: M0~M9의 모든 문구, 후기 4개, 잠정 플랜 4개, FAQ 14개, 돈의 경계 문구가 동일하다. 실제 존재하는 공개 경로만 링크 대상으로 바꿨다.
- Accessibility: H1 1개, 중복 ID 0개, skip link, 탭 역할/선택 상태, details/summary, 모바일 메뉴 확장 상태, reduced-motion 분기를 확인했다.

## Findings

- P0: 없음.
- P1: 없음.
- P2: 없음.
- P3: 개발 서버에서만 Next.js 개발 도구 아이콘이 설계 노트 버튼 옆에 보인다. 프로덕션 빌드에는 포함되지 않아 수정하지 않는다.

## Comparison history

1. 이전 구현 비교
   - [P1] 별도 React/CSS 구현이 승인 HTML의 전체 화면 구조, 타이포, 제품 장면과 달랐다.
   - Fix: 근사 구현 파일을 제거하고 `app/page.tsx`가 승인 HTML의 CSS·마크업·런타임을 직접 사용하는 단일 기준 구조로 변경했다.
   - Post-fix evidence: 1440/834/375 세 뷰포트의 문서 치수와 화면 캡처, 주요 섹션 computed style가 일치했다.
2. 첫 정합 비교
   - [P2] Tailwind 전역 초기화 때문에 버튼 글자 자간이 승인 HTML의 `normal`이 아니라 `-0.16px`로 상속되어 설계 노트 버튼 폭이 129.42px 대신 128.14px였다.
   - Fix: 홈 주입 스타일 끝에 `button{letter-spacing:normal}`을 추가했다.
   - Post-fix evidence: 16개 주요 셀렉터의 박스와 핵심 computed style 비교가 전부 동일해졌다.

## Open Questions

- 없음. 실제 정책 화면과 가격 확정은 이 홈 정합 구현과 분리된 후속 작업이다.

## Implementation Checklist

- [x] 승인 HTML을 화면 단일 기준으로 연결
- [x] 실제 존재하는 CTA 경로 연결
- [x] 데스크톱·태블릿·모바일 전체 치수 비교
- [x] M2, M4, M6, M8 집중 비교
- [x] 모바일 메뉴·설계 노트·CTA 이동 검증
- [x] 콘솔 warning/error 확인
- [x] `npm run verify`
- [x] `npm run build -- --webpack`

## Follow-up Polish

- 실제 현장 사진, 확정 가격, 정책 화면이 준비되면 승인 HTML부터 갱신하고 같은 QA를 반복한다.

final result: passed
