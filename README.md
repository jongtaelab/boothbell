# 부스벨 (BoothBell)

축제 부스를 위한 주문 키오스크. 손님이 태블릿에서 직접 주문하고 **부스 계좌로 바로 송금**합니다.

> **부스벨은 손님 돈을 받지도, 보관하지도, 대신 보내지도 않습니다.**
> 주문 정보만 다룹니다. 이건 편의가 아니라 법적 제약입니다 — 자금을 중개하면
> 미등록 전자금융업이 됩니다. 이 원칙을 깨는 기능은 어떤 이유로도 넣지 않습니다.
> → [`02-money.md`](claude/docs/product/02-money.md)

## 빠른 시작

```bash
cp .env.example .env.local     # 값을 채우세요
npm install
npm run db:push                # 테이블 생성
npm run db:setup               # RLS 정책 적용  ★ 빠뜨리면 부스 격리가 없습니다
npm run verify                 # 타입 검사 + 테스트
npm run dev
```

DB 없이 화면만 볼 거면 `npm run dev` 만으로도 됩니다.

## 구조

```
app/                  화면 (App Router)
  page.tsx            P1 랜딩
  (auth)/             A1~A4 가입·로그인·재설정·인증
  app/                B1~B8 부스 어드민
  k/                  K0~K4 키오스크·호출 화면
  admin/              S0~S3 슈퍼어드민
components/ui/        공통 부품 (버튼·배지·카드·배너·스켈레톤·빈상태)
lib/
  db/schema.ts        테이블 정의
  db/tx.ts            ★ 트랜잭션 + 부스 컨텍스트 — 격리의 중심
  db/repo/            저장소. 화면은 여기만 부른다
  queue.ts            대기번호 원자적 발급 · 영업일 계산
  order-status.ts     주문 상태 머신
  crypto.ts           계좌·전화번호 암호화
drizzle/0001_rls.sql  RLS 정책
tests/                병합 차단 테스트
claude/               작업 운영체계 + 설계 문서 (→ CLAUDE.md)
```

## 반드시 지킬 것

### 1. 부스 데이터는 `withBooth()` 안에서만 만진다

```ts
await withBooth({ type: "account", boothId, accountId, role }, async (tx) => {
  return orders.listForQueue(tx, serviceDate);
});
```

Supabase 커넥션 풀러(transaction mode)에서는 커넥션이 요청마다 바뀝니다.
`SET`(세션 단위)을 쓰면 컨텍스트가 엉뚱한 요청에 남거나 사라져서 **격리가 조용히 깨집니다** —
에러도 안 나고 남의 부스 데이터가 그냥 보입니다. 그래서 트랜잭션 안에서 `SET LOCAL` 만 씁니다.

`tests/no-raw-db.test.ts` 가 이 규칙을 어긴 파일을 찾아 빌드를 막습니다.

### 2. 대기번호는 `MAX+1` 로 뽑지 않는다

키오스크 2대가 동시에 주문하면 같은 번호가 나옵니다 (팬텀 리드).
`nextQueueNumber()` 의 원자적 UPSERT 만 씁니다.

### 3. 전화번호는 발송 직후 지운다

로그·오류 메시지에도 남기지 않습니다. `clearPhone()` 을 쓰고,
`console.log` 에 번호를 넣지 마세요 — 테스트가 막습니다.

### 4. 감사 로그는 수정·삭제할 수 없다

RLS 에 UPDATE/DELETE 정책이 없고 트리거가 한 번 더 막습니다.
슈퍼어드민도 지울 수 없습니다.

### 5. 색·간격을 직접 쓰지 않는다

`app/globals.css` 의 토큰만 씁니다. `bg-brand-700`, `text-ink-600` 처럼.
완료 상태는 초록이 아니라 **회색**입니다 — 브랜드색과 충돌합니다.

## 명령어

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run verify` | 타입 검사 + 테스트 (커밋 전에 돌리세요) |
| `npm run db:push` | 스키마를 DB 에 적용 |
| `npm run db:setup` | RLS 정책 적용 |
| `npm run db:studio` | DB 내용 브라우저로 보기 |

## 설계 문서 — `claude/docs/`

| 문서 | 내용 |
|---|---|
| [`02-money.md`](claude/docs/product/02-money.md) | 자금 구조 · 법적 근거 |
| [`04-tenancy-security.md`](claude/docs/product/04-tenancy-security.md) | 권한 매트릭스 · 격리 |
| [`05-data-model.md`](claude/docs/product/05-data-model.md) | 스키마 · 동시성 · RLS |
| [`06-flows.md`](claude/docs/product/06-flows.md) | 상태 머신 · 사용자 흐름 |
| [`07-screens.md`](claude/docs/product/07-screens.md) | 화면 24개 명세 |
| [`08-architecture.md`](claude/docs/product/08-architecture.md) | 인프라 · 규모 산정 · 구축 절차 |
| [`design/`](claude/docs/design/) | 색 · 타이포 · 레이아웃 · 상태 |
| [`목업 38개`](claude/docs/mockup/부스벨-전체화면.html) | 화면 목업 38개 |
