# Design QA

## Desktop product frame

- Source visual truth: `/var/folders/gb/06b4sybj1jvdqd3d173rprz00000gn/T/TemporaryItems/NSIRD_screencaptureui_oZeKEb/스크린샷 2026-09-17 오전 10.20.27.png`
- Implementation screenshot: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/30-settings-desktop-centered-frame.png`
- Preserved login screenshot: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/29-login-public-layout-preserved.png`
- Account navigation screenshot: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/36-account-billing-navigation.png`
- Combined comparison: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/34-centered-frame-reference-comparison.png`
- Viewport and state: BoothBell `/app/settings`, authenticated owner, 1440×900 CSS px, DPR 1. Responsive measurements were also taken at 1920×1080, 1024×768, 768×1024, and 390×844.
- Pixel normalization: source 3024×1660 px and implementation capture 1440×900 px were independently downsampled to 1200 px width for the combined full-view comparison. The reference's left assistant panel and travel content are not design targets; only its centered, bounded app-surface composition is used.

**Full-view comparison evidence**

- The implementation now follows the requested composition: a single 1024px product surface centered on a muted outer canvas, with a 1px vertical boundary on both sides.
- At 1440px the measured frame is x=208–1232; at 1920px it is x=448–1472. Header, navigation, status, and body stay inside the same frame.
- At 1024px and below the frame becomes the full viewport width, removes its side borders, and does not create horizontal overflow.
- At 1440px the login page has no product frame: its header remains 1200px wide at x=120–1320, the login card remains 400px wide at x=520–920, and the page keeps the original open side whitespace.

**Focused region evidence**

- A separate crop was unnecessary because the requested change concerns the full-page frame boundary. The 1440px capture makes both boundaries, outer margins, header alignment, and 820px form body visible at once.

**Required fidelity surfaces**

- Fonts and typography: existing BoothBell type scale, weights, wrapping, and hierarchy are preserved.
- Spacing and layout rhythm: the outer frame changes to 1024px; the established 820px readable form width and internal spacing are preserved.
- Colors and visual tokens: existing `ink-100`, `ink-50`, and `ink-200` tokens provide the outer canvas, product surface, and boundary. No new palette or decorative effect was introduced.
- Image quality and assets: no new image asset was needed; the supplied brand asset and Lucide product icons remain unchanged.
- Copy and content: no user-facing copy changed.

**Findings**

- No actionable P0, P1, or P2 mismatch remains for the requested centered desktop frame.
- P3: the reference has a stronger gray canvas contrast. BoothBell intentionally uses its existing neutral tokens to keep the frame quiet and consistent with the product.

**Comparison history**

- Initial implementation introduced the centered 1024px frame and responsive border rule.
- Browser measurement and the combined comparison found no P0/P1/P2 issue, so no visual correction loop was required.

**Primary interactions and console**

- The public main and login layouts were checked unchanged. Plan selection, billing return, authenticated settings rendering, and responsive reflow were loaded from the production build.
- The authenticated owner flow was checked from `내 계정` to `내 이용권`, back to `계정 정보`, and into `내 이용권` again. Both links remain visible on both pages; `aria-current="page"` follows the active page.
- At 390px the account sub-navigation measured x=16–374 within the viewport, with document scroll width equal to the 390px viewport.
- Browser console warnings/errors: none.

## Withdrawal form follow-up

- Evidence: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/37-withdrawal-form-rounded-fields.png`, `38-withdrawal-select-rounded-open.png`, `39-withdrawal-form-mobile.png`.
- The danger form now keeps an 8px label-to-control gap for the scope, password, and confirmation fields. The booth-name field keeps the same control rhythm after its explanatory sentence.
- Text controls and the scope trigger are 48px high with a 16px radius. The opened scope menu uses a 16px outer radius and a 12px, 44px-high option instead of the operating system's square blue native menu.
- The custom select retains the `scope=booth` form value, exposes the trigger as a combobox, opens with Enter, closes with Escape, and keeps the active option focus.
- At 1440px and 390px the document width equals the viewport width. The 390px menu stays within x=37–363 and does not create horizontal overflow.
- The destructive action was not submitted during visual QA.

## Shared select and switch follow-up

- Evidence: `claude/in-progress/2026-09-17_실결제_UI_사용흐름_점검/screenshots/40-settings-page-size-select.png`, `41-device-mode-select.png`, `42-menu-soldout-switch.png`, `43-settings-select-mobile.png`.
- Every remaining native `<select>` was removed. Page-size, admin booth status, and admin subscription status now use the same select primitive as withdrawal scope, device mode, and team role.
- Default select triggers are 48px high with a 16px radius. Menus use a 16px radius and show all options as 44px rows instead of limiting the popup to one trigger-height row.
- The shared on/off switch is now a visible 48×28px pill with a 24px thumb. The menu sold-out control and the disabled SMS-preparation control use the same geometry.
- Page-size selection was checked at desktop width and 390px. The mobile popup stayed inside x=37–267, document width equaled the 390px viewport, Enter/Escape worked, and the hidden form value changed from `20` to `50` and back to `20` without submitting the form.
- Device mode showed both options in the rounded menu. One local fixture menu was toggled sold out and immediately restored; the track changed from neutral to brand green and the 24px thumb moved across the pill. Admin-only menus passed type and production-build validation; no admin mutation was executed.


## 홈·재밋 랜딩 화면 일치

> 점검일: 2026-09-17 · 공개 대상: <https://wv1789028292045006.zaemit.ai/>

## 비교 자료

| 구분 | 경로 |
|---|---|
| 사용자 참고 — 캡슐형 `영업 중` | `claude/in-progress/2026-09-16_재밋_랜딩_홈_동기화/evidence/참고_영업중_라벨.png` |
| 사용자 참고 — 검은 호출 화면 | `claude/in-progress/2026-09-16_재밋_랜딩_홈_동기화/evidence/참고_호출화면_검정.png` |
| 구현 결과 — 흰 호출 화면 | `claude/in-progress/2026-09-16_재밋_랜딩_홈_동기화/evidence/구현_호출화면_흰색.png` |
| 사용자 제보 — 중복 푸터 | `claude/in-progress/2026-09-16_재밋_랜딩_홈_동기화/evidence/06-footer-duplicate-live.png` |

## 검수 조건

| 화면 | 뷰포트 | 상태 |
|---|---:|---|
| 공개 재밋 랜딩 | 1280 × 720, DPR 1 | 제품 화면의 `호출` 앵커 선택 |
| 공개 재밋 랜딩 | 393 × 852, DPR 1 | 모바일 `호출` 앵커 선택 |

## 발견과 수정 이력

| 등급 | 발견 | 조치 | 재검수 |
|---|---|---|---|
| P1 | 호출 화면만 검은 배경이라 현재 홈의 흰 제품 UI와 톤이 끊김 | 호출 패널을 흰색으로 바꾸고 준비번호는 녹색, 대기번호는 연회색으로 유지 | 통과 |
| P1 | `영업 중`, 후기 주제, 요금 상태가 둥근 캡슐 배경으로 반복돼 장식 라벨처럼 보임 | 상태 의미는 유지하되 배경·테두리·과도한 패딩을 제거해 일반 텍스트로 변경 | 통과 |
| P1 | 공모전 랜딩의 제품 화면은 길게 나열돼 홈의 탭 이동 감각이 부족함 | 주문·계산대·주방·호출·마감 고정 내비게이션과 앵커 이동을 추가 | 통과 |
| P2 | 장면 이름 앞의 `01 ·` 표기가 반복돼 템플릿 인상이 강함 | 화면 이름만 남겨 사람이 만든 제품 설명처럼 단순화 | 통과 |
| P1 | 도입 문의 아래 공용 푸터가 두 번 반복됨 | 중복 프레임을 정리하고 공용 헤더·푸터를 각각 한 번만 노출 | 통과 |

## 최종 확인

- 사용자 첨부 화면과 구현 화면을 한 번의 비교 입력에서 원본 해상도로 함께 확인했다.
- 데스크톱과 모바일 모두 문구·번호·강조 순서가 유지되고 수평 넘침이 없다.
- 호출 패널 배경은 `rgb(255, 255, 255)`, `영업 중` 배경은 투명으로 계산됐다.
- 제품 화면 내비게이션에서 `호출`을 선택하면 `#bb2-scene-display`가 뷰포트 상단으로 이동한다.
- 공개 브라우저 콘솔 warning/error는 0건이다.
- 공개 DOM은 헤더 1개·푸터 1개·문의폼 1개·`main` 1개·`h1` 1개이며, 하단에서 푸터가 한 번만 보인다.


final result: passed

---

# Design QA — 기능 섹션 세로 간격 조정 (2026-09-18)

## Evidence

- source visual truth:
  - `/Users/jongtae/Desktop/스크린샷 2026-09-18 오전 1.02.11.png`
  - `/Users/jongtae/Desktop/스크린샷 2026-09-18 오전 1.02.26.png`
  - `/var/folders/gb/06b4sybj1jvdqd3d173rprz00000gn/T/TemporaryItems/NSIRD_screencaptureui_A3ZJFB/스크린샷 2026-09-18 오전 1.03.00.png`
- implementation: `http://localhost:3004/#features`, Codex 인앱 브라우저 캡처
- source pixels: 2534×1740, 2532×738, 2466×646
- implementation pixels/CSS viewport: 1292×908, 1× CSS 크기
- state: 데스크톱 라이트 테마, 기능 스크롤 장면 0, 고정 상태
- density normalization: 참고 캡처의 고밀도 픽셀은 CSS 좌표로 환산하고, 구현은 실제 DOM 경계 좌표로 간격을 확인했다.

## Full-view comparison evidence

상단 바 아래 제목이 기존보다 내려가 숨 쉴 공간이 생겼고, 탭 아래 미리보기는 바로 이어지는 한 묶음으로 보인다. 카드·탭·타이포그래피·색상은 변경 전과 동일하다.

## Focused region comparison evidence

- 상단 바 하단 72px, 제목 상단 106px로 간격 34px 확인.
- 탭 하단 251px, 활성 미리보기 상단 284px로 간격 약 33px 확인.

## Required fidelity surfaces

- Fonts and typography: 변경 없음. 기존 글꼴·크기·굵기·줄바꿈 유지.
- Spacing and layout rhythm: 요청한 상단과 중간 간격만 조정했으며 카드 내부 간격은 유지.
- Colors and visual tokens: 변경 없음.
- Image quality and asset fidelity: 음식 이미지와 아이콘 자산 변경 없음.
- Copy and content: 변경 없음.

## Findings

실행 가능한 P0/P1/P2 차이는 없다.

## Browser checks

- primary interactions tested: 기능 해시 진입, 고정 상태, 스크롤 장면 `0 → 1` 전환과 활성 패널 동기화
- console: React 개발 모드의 `eval()` 제한 안내 외 화면 코드 런타임 오류 없음

## Comparison history

- 1차 측정: 상단 바–제목 약 10px, 탭–미리보기 100px 이상으로 사용자 지적 재현.
- 수정 후 측정: 각각 34px, 약 33px로 조정. 추가 P0/P1/P2 없음.

## Implementation Checklist

- [x] 상단 제목 영역 아래로 이동
- [x] 탭과 미리보기 간격 축소
- [x] 문구·카드·모바일·스크롤 계산 유지
- [x] 브라우저와 테스트 검증

## Follow-up Polish

없음.

final result: passed

## 모바일 기능 소개 다음 섹션 간격 축소

- Source visual truth: `/Users/jongtae/Desktop/스크린샷 2026-09-17 오후 7.33.52.png`
- Implementation: Codex in-app browser `http://localhost:3101/#features`
- Viewport and state: 431×807 CSS px, `마감` 장면 선택 후 돈 흐름 섹션 진입

**Evidence**

- 변경 전 마지막 카드 하단에서 돈 흐름 제목까지 약 503px이었다.
- 모바일 장면 모드에서 돈 흐름 섹션을 144px 당긴 뒤 마지막 카드와 다음 제목 사이는 약 375px로 줄었다.
- 돈 흐름 제목은 기능 스토리 종료선보다 8px 아래에 남아 겹치지 않는다.
- 5개 장면의 스크롤 트랙 높이와 선택 계산은 유지해 전환 속도·역방향 동작에 영향을 주지 않는다.
- 데스크톱과 모션 감소 모드는 해당 규칙의 적용 대상이 아니다.

**Findings**

- P0/P1/P2 차이 없음.

final result: passed

## 데스크톱 기능 탭을 모바일 UI와 통일

- Source visual truth: `/Users/jongtae/Desktop/스크린샷 2026-09-17 오후 7.24.02.png`, `/Users/jongtae/Desktop/스크린샷 2026-09-17 오후 7.24.18.png`
- Implementation: Codex in-app browser `http://localhost:3101/#features`
- Target: 데스크톱의 원형 점 표시를 모바일의 탭 구분선·짧은 이동 라인 구조로 교체

**Evidence**

- 공통 탭 규칙에서 원형 `::after`를 제거하고, 탭 그룹의 30×3px 활성 라인을 선택 인덱스에 맞춰 이동시킨다.
- 두 번째 탭부터 1×18px 세로 구분선을 표시한다.
- 기존 탭 내부 진행 요소는 숨겨 활성 표시가 겹치지 않는다.
- 모바일 431px에서 주방 탭 선택 시 활성 라인 위치 변경, 5개 구획, `scrollWidth=431`을 확인했다.
- 같은 공통 선택자를 사용하므로 데스크톱도 모바일과 동일한 시각 규칙을 사용하고, 기존 sticky 장면 전환 로직은 변경하지 않았다.

**Findings**

- P0/P1/P2 차이 없음.

final result: passed

## 홈 돈 흐름 반복 설명 제거

- Source instruction: `결제와 주문 기록을 한곳에서 확인하세요`, 보조 설명, `입금 확인과 환불` 행 전체 제거
- Implementation: Codex in-app browser `http://localhost:3101/#money`
- Viewport and state: 431×807 CSS px, DPR 2, `#money` 진입 상태

**Evidence**

- 섹션의 접근성 텍스트에는 상단 핵심 제목·설명, 결제 경로, 하단 수수료 안내만 남았다.
- 제거한 내용의 빈 컨테이너나 구분선이 남지 않고 도식 카드가 바로 이어진다.
- 문서 `scrollWidth` 431px로 뷰포트 폭과 일치한다.
- 기존 색상, 타이포그래피, 브랜드 이미지, 도식 구조는 변경하지 않았다.

**Findings**

- P0/P1/P2 차이 없음.

final result: passed

## 홈 돈 흐름 수수료 안내 위치 조정

- Source visual truth: `/var/folders/gb/06b4sybj1jvdqd3d173rprz00000gn/T/TemporaryItems/NSIRD_screencaptureui_IpilxG/스크린샷 2026-09-17 오후 7.00.55.png`, `/var/folders/gb/06b4sybj1jvdqd3d173rprz00000gn/T/TemporaryItems/NSIRD_screencaptureui_9jW7ho/스크린샷 2026-09-17 오후 7.01.30.png`
- Implementation: Codex in-app browser `http://localhost:3101/#money` live capture
- Viewport and state: 431×807 CSS px, DPR 2, `#money` 도식 하단. 데스크톱 규칙은 1440px 그리드 선언과 production 렌더 구조를 함께 확인했다.
- Pixel normalization: 사용자 화면은 배치 의도 확인용이며 1:1 복제 대상이 아니다. 구현 캡처는 431×807 CSS px에서 원본 배율로 확인했다.

**Full-view comparison evidence**

- 상단 제목·설명·소제목·본문은 사용자 지정 문구를 그대로 유지했다.
- 위쪽 정의 목록에서는 `주문대금 수수료 0원` 행이 빠지고 `입금 확인과 환불`만 남았다.
- 도식 하단의 긴 주문 기록 안내 3줄은 제거되고 `주문대금 수수료 0원`과 서비스 이용료 구분 문장만 남았다.
- 모바일 문서 `scrollWidth`는 뷰포트와 같은 431px이었다.

**Focused region evidence**

- 도식 하단을 화면 상단 가까이 이동해 아이콘, `주문대금 수수료 0원`, 보조 문장의 기준선과 줄바꿈을 확인했다.
- 다음 `준비는 전날 밤에` 섹션까지 함께 보여 카드 종료 여백과 섹션 연결이 끊기지 않는지 확인했다.

**Required fidelity surfaces**

- Fonts and typography: 기존 글꼴·굵기·크기를 유지하고 `0원`만 기존 브랜드 강조색으로 한 단계 강조했다.
- Spacing and layout rhythm: 기존 도식 카드의 상단 구분선과 아이콘 간격을 재사용했다. 새 카드나 장식은 추가하지 않았다.
- Colors and visual tokens: 기존 `--b700`, `--i200` 토큰만 사용했다.
- Image quality and asset fidelity: 기존 `/brand/boothbell.png` 자산을 그대로 사용했다.
- Copy and content: 사용자가 유지하라고 지정한 상단 문구는 바꾸지 않았고, 삭제·이동 요청 대상만 조정했다.

**Findings**

- P0/P1/P2 차이 없음.
- 데스크톱에서는 같은 DOM이 860px 제한 폭 안에서 렌더링되며, 한 행이 된 운영 정보와 하단 수수료 안내가 각 영역의 폭을 넘지 않는다.

**Comparison history**

- 첫 렌더에서 모바일 431×807 기준 상단 정보·도식 하단·다음 섹션 연결을 확인했다.
- 가로 넘침과 문구 누락이 없어 추가 시각 보정은 필요하지 않았다.

final result: passed

## 메인 안내문구 중앙 정렬

## 비교 대상

- source visual truth:
  - `/Users/jongtae/Desktop/스크린샷 2026-09-18 오전 12.34.54.png` — 결제 안내 원본 상태
  - `/Users/jongtae/Desktop/스크린샷 2026-09-18 오전 12.35.25.png` — 중앙형 제목·설명 구성 기준
  - `/var/folders/gb/06b4sybj1jvdqd3d173rprz00000gn/T/TemporaryItems/NSIRD_screencaptureui_dV63no/스크린샷 2026-09-18 오전 12.36.00.png` — 준비 안내와 카드 원본 상태
- implementation: `http://127.0.0.1:3004/#money`, `http://127.0.0.1:3004/#setup`
- implementation screenshot: Codex 인앱 브라우저에서 이 작업 대화에 캡처한 1440×900 및 390×844 이미지
- viewport/state: 데스크톱 1440×900, 모바일 390×844, 라이트 테마, 결제·준비 섹션 첫 장면
- source pixels: 3006×1604, 1470×344, 2808×1616
- implementation pixels/CSS size: 1440×900 및 390×844, 브라우저 뷰포트와 캡처가 같은 1× CSS 크기
- density normalization: 원본은 구성 참고용으로 앱 영역을 비교했고, 구현은 CSS 1×로 확인했다. 픽셀 복제가 아니라 사용자가 지정한 텍스트 중앙 정렬·자연 줄바꿈을 판정 대상으로 삼았다.

## Full-view comparison evidence

- 결제 안내는 기존 좌우 분할에서 제목과 설명이 한 축에 모인 중앙형 구성으로 바뀌었다. 1440px에서는 제목과 설명이 각각 한 줄이며, 390px에서는 단어 단위로 자연스럽게 줄이 바뀐다.
- 준비 안내도 데스크톱에서 제목과 설명이 중앙에 모이고, 1440×900에서 첫 카드가 잘림 없이 한 화면에 들어온다.
- 모바일에서는 제목이 2줄, 설명이 3줄로 자연스럽게 바뀌며 카드 폭과 내부 내용이 기존 모바일 규칙을 유지한다.

## Focused region comparison evidence

제목·설명·첫 준비 카드 영역을 별도로 확인했다. 이번 변경은 해당 영역만 대상으로 하므로 다른 섹션의 집중 비교는 필요하지 않았다.

## Required fidelity surfaces

- Fonts and typography: 기존 Pretendard, 굵기, 크기, 행간, 색상 계층을 그대로 유지했다. 강제 `<br>`만 제거해 폭에 따른 자연 줄바꿈을 확인했다.
- Spacing and layout rhythm: 중앙축과 제목-설명 간격이 두 번째 참고 이미지의 구조와 맞는다. 준비 카드 최대 높이와 상하 여백은 기존 값을 유지한다.
- Colors and visual tokens: 기존 검정·브랜드 녹색·밝은 배경 토큰을 변경하지 않았다.
- Image quality and asset fidelity: 결제 흐름 도식, 브랜드 이미지, 아이콘 자산을 변경하거나 대체하지 않았다.
- Copy and content: 사용자가 지정한 문구를 그대로 유지했다.

## Findings

실행 가능한 P0/P1/P2 차이는 없다.

## Browser checks

- primary interactions tested: 해시 이동으로 결제·준비 섹션 진입, 데스크톱/모바일 반응형 전환, 준비 장면 `0 → 1 → 2` 스크롤 전환
- console: 인앱 브라우저의 개발 모드에서 React 디버깅용 `eval()` 제한 안내 2건이 있었고, 화면 코드의 런타임 오류는 없었다. 이 안내는 React 개발 모드 전용이며 프로덕션에서는 사용되지 않는다.

## Comparison history

- 1차 비교: 중앙 정렬과 자연 줄바꿈을 확인했다.
- 사용자 피드백 보정: 준비 카드 높이·여백 변경을 원복하고, 기존 스크롤 장면 전환을 직접 재확인했다.

## Implementation Checklist

- [x] 결제 안내 중앙 정렬
- [x] 준비 안내 중앙 정렬
- [x] 강제 줄바꿈 제거
- [x] 준비 카드 높이·상하 여백 및 스크롤 장면 규칙 유지
- [x] 데스크톱·모바일 시각 확인

## Follow-up Polish

없음.

final result: passed
