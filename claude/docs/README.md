# 프로젝트 문서

> 설계 원본이 전부 여기 있다. 코드와 같은 저장소라 **문서와 코드가 같이 버전 관리된다.**
> RLS 를 고치면 `product/05-data-model.md` 도 같은 커밋에 들어간다.

## 구조

```
claude/docs/
├── product/      설계 문서 13개 — 무엇을 왜 만드는가
├── design/       색·타이포·레이아웃·상태·프롬프트
├── mockup/       화면 목업 (단일 HTML) — 화면의 시각 기준
├── archive/      폐기된 이전 설계 (참고용, 수정하지 않는다)
├── 전체구조.md    위 문서를 하나로 합친 판 (설계 의도)
└── 전체구조_코드.md  지금 코드가 실제로 어떻게 생겼나 (계층 · 라우트 · 모듈 · 테스트)
```

## product/ — 설계 문서

| 문서 | 내용 | 언제 보나 |
|---|---|---|
| [`00-README.md`](product/00-README.md) | 문서 색인 · 읽는 순서 | 처음 |
| [`01-product.md`](product/01-product.md) | 제품 정의 · 타깃 · 전제 | 방향이 헷갈릴 때 |
| [`02-money.md`](product/02-money.md) | **자금 구조 · 법적 근거** | 결제·정산 작업 전 **필수** |
| [`03-pricing.md`](product/03-pricing.md) | 요금제 · 그로블 웹훅 | 구독 작업 |
| [`04-tenancy-security.md`](product/04-tenancy-security.md) | **권한 매트릭스 · 부스 격리** | 권한·RLS 작업 전 **필수** |
| [`05-data-model.md`](product/05-data-model.md) | 스키마 · 동시성 · RLS 정책 | 스키마 변경 시 |
| [`06-flows.md`](product/06-flows.md) | 주문 상태 머신 · 사용자 흐름 | 상태 전이 작업 |
| [`07-screens.md`](product/07-screens.md) | 화면 25개 명세 | 화면 구현 시 |
| [`08-architecture.md`](product/08-architecture.md) | 인프라 · 규모 · **구축 절차 §13** | 배포·환경 작업 |
| [`09-reliability.md`](product/09-reliability.md) | 동시성 · 부하 테스트 | 초안 |
| [`10-operations.md`](product/10-operations.md) | 로그 · 모니터링 · 런북 | 초안 |
| [`11-legal-privacy.md`](product/11-legal-privacy.md) | 처리방침 · 전화번호 파기 · **회원/부스 탈퇴와 법정 분리 보관** | 초안 |
| [`DECISIONS.md`](product/DECISIONS.md) | 결정 기록 D-001~D-074 | **왜 이렇게 됐는지 궁금할 때 제일 먼저** |

## design/ — 디자인 규칙

| 문서 | 내용 |
|---|---|
| [`01-principles.md`](design/01-principles.md) | 원칙 · 안티패턴 |
| [`02-color.md`](design/02-color.md) | 색 — 완료는 **회색**이다 |
| [`03-typography.md`](design/03-typography.md) | Pretendard · `tabular-nums` · `keep-all` |
| [`04-layout.md`](design/04-layout.md) | 간격 · 터치 영역 · **반응형 §8** |
| [`06-states.md`](design/06-states.md) | 화면당 8상태 |
| [`09-prompts/`](design/09-prompts/) | 디자인 생성 프롬프트 — 목업의 `<section id="s-…">` 을 붙여 쓴다 |

토큰은 코드에도 들어가 있다 → [`app/globals.css`](../../app/globals.css)

## mockup/

[`부스벨-전체화면.html`](mockup/부스벨-전체화면.html) — 화면 40개 · 아트보드 91개.
브라우저로 열면 폰 / 아이패드 세로 / 아이패드 가로를 전환하며 볼 수 있다.

**화면을 구현할 때는 이걸 옆에 띄워둔다.** 색·간격·글자 크기를 다시 정할 필요가 없다.
단 마크업을 복사하지는 않는다 — 인라인 스타일이라 그대로 쓰면 토큰 체계가 깨진다.

> 835KB 다. 통째로 열지 말고 필요한 화면 이름만 찾는다.

## archive/

축제 패키지 모델 기준의 이전 설계. 셀프서비스 SaaS 로 전환하면서 폐기됐다.
`Festival` 계층 · 초대 링크 온보딩 · PIN 인증 · `Tenant` 계층이 여기 있다.

**수정하지 않는다.** 폐기 사유는 [`DECISIONS.md`](product/DECISIONS.md) 참조.

---

## 코드 규칙

[`boothbell/README.md`](../../README.md) 의 「반드시 지킬 것」 5가지를 따른다.

1. 부스 데이터는 `withBooth()` 안에서만 만진다
2. 대기번호는 `MAX+1` 로 뽑지 않는다 (원자적 UPSERT만)
3. 전화번호는 마감 후 7일에 지운다 — 로그에는 남기지 않는다
4. 감사 로그는 수정·삭제할 수 없다
5. 색·간격을 직접 쓰지 않는다 (`globals.css` 토큰만)

## 이 프로젝트에서 절대 하지 않는 것

> **부스벨은 손님 돈을 받지도, 보관하지도, 대신 보내지도 않는다.**
> 편의가 아니라 법적 제약이다 — 자금을 중개하면 미등록 전자금융업이 된다.
> 「대신 받아서 정산해 주면 편하지 않나」 같은 제안은 어떤 형태로도 받지 않는다.
> → [`02-money.md`](product/02-money.md)

| 하지 않는 것 | 이유 |
|---|---|
| 손님 결제를 부스벨 계좌로 받기 | 미등록 PG 영업 (3년 이하 징역 / 2천만원 이하 벌금) |
| 매출의 %를 수수료로 받기 | 위와 같음. 정액 구독만 |
| 손님 전화번호를 7일 넘게 보관 · 슈퍼어드민이 조회 | 마감 후 7일 삭제. 운영자(staff·owner)만 본다. 슈퍼어드민은 못 본다 |
| 슈퍼어드민의 계좌 변경·계정 대행 로그인 | 코드에 경로 자체를 만들지 않는다 |
| 감사 로그 삭제 | 지울 수 있는 로그는 로그가 아니다 |

## 문서를 고칠 때

| 원칙 | 내용 |
|---|---|
| **기존 파일 우선** | 새 파일을 만들지 않는다. `find` 로 기존 위치를 찾고 그 자리에서 고친다 |
| **결정은 DECISIONS 에** | 왜 그렇게 정했는지는 `product/DECISIONS.md` 에 번호를 달아 남긴다 |
| **archive 는 불변** | 폐기된 설계도 그대로 둔다. 당시 판단이 자산이다 |
| **문서와 코드를 같은 커밋에** | 스키마를 고치면 `05-data-model.md` 도 같이 |
