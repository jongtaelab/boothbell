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
npm run db:setup               # 저장소 SQL 로 테이블·정책·권한을 한 번에 (적용 이력으로 이미 한 것은 건너뜀)  ★ db:push 는 막혀 있다
                               # 이 방식을 처음 쓰는 기존 DB 는 한 번만: npm run db:setup -- --baseline  (0009 까지만 있으면 --baseline=0009)
npm run db:role                # 앱 역할 비밀번호 · BYPASSRLS 확인   ★ DATABASE_URL 은 반드시 boothbell_app
npm run verify                 # 타입 검사 + 테스트
npm run dev
```

DB 없이 화면만 볼 거면 `npm run dev` 만으로도 됩니다.

## 구조

> 자세한 지도(계층 · 라우트 · 모듈 · 테스트)는 [`claude/docs/전체구조_코드.md`](claude/docs/전체구조_코드.md) 에 있다.

```
app/                  화면 (App Router)
  page.tsx            P1 랜딩
  (auth)/             A1~A4 가입·로그인·재설정·인증
  app/                B1~B7 · B9 부스 어드민 (B8 활동 로그는 없다 — D-070)
  k/                  K0~K5 키오스크·호출 화면
  admin/              S0~S3 슈퍼어드민
components/ui/        공통 부품 15개
                        자체 6 — 버튼·배지·카드·배너·스켈레톤·빈상태 (부스벨 규칙 포함)
                        shadcn 9 — 다이얼로그·확인창·스위치·셀렉트·체크박스·입력·라벨·OTP·토스트
                        (쓰지 않던 drawer·tabs·table·chart·collapsible 은 2026.09.14 제거 — 필요하면 npx shadcn add)
lib/
  db/schema.ts        테이블 정의
  db/tx.ts            ★ 트랜잭션 + 부스 컨텍스트 — 격리의 중심
  db/repo/            저장소 9개 (orders · menu · business-day · booth · kiosk · team · notifications · webhooks · system)
  domain/             쓰기 유스케이스. Server Action 은 여기를 지난다
  queue.ts            대기번호 원자적 발급 (영업일은 business_day 에서 온다)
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

### 3. 전화번호는 마감 후 7일에 지운다

운영자(staff·owner)만 보존기한 안의 전체 번호를 주문 카드에서 봅니다. 키오스크는 보지 못하고, 슈퍼어드민 목록에는 마스킹된 값만 표시합니다.
`business_day.phone_purge_at` 이 지나면 `purgePhones()` 가 지웁니다.
로그·오류 메시지에는 남기지 않습니다 — `console.log` 에 번호를 넣지 마세요. 테스트가 막습니다.

### 4. 주문은 열린 영업일이 있어야 받는다

`business_day` 에 `closed_at IS NULL` 인 행이 없으면 주문 생성은 409 입니다.
주문의 `service_date` 는 시각으로 계산하지 않고 열린 영업일의 값을 복사합니다.
미결제(PENDING) 주문은 마감 때 `'마감 미결제'` 로 일괄 취소됩니다. `EXPIRED` 상태는 없습니다.

### 5. 감사 로그는 수정·삭제할 수 없다

RLS 에 UPDATE/DELETE 정책이 없고 트리거가 한 번 더 막습니다.
슈퍼어드민도 지울 수 없습니다.

### 6. 색·간격을 직접 쓰지 않는다

`app/globals.css` 의 토큰만 씁니다. `bg-brand-700`, `text-ink-600` 처럼.
완료 상태는 초록이 아니라 **회색**입니다 — 브랜드색과 충돌합니다.

### 7. Server Action 은 `ActionResult` 로 답하고, 사용자 문구는 `DomainError` 로 던진다

```ts
export async function saveMenuAction(input: unknown): Promise<ActionResult> {
  const session = await requireAccount();                 // 관문 먼저
  const parsed = itemSchema.safeParse(input);              // .parse() 대신 safeParse
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요");
  try { await menuDomain.saveMenu(session, parsed.data); return ok(); }
  catch (error) { return fail(actionError(error, "메뉴를 저장하지 못했습니다")); }
}
```

- 응답은 `lib/action-error.ts` 의 `ActionResult` 하나 — 성공 `ok({...})`, 실패 `fail(문구, { code?, field?, ...플래그 })`. `useActionState` 초기값은 `null`.
- 예외에서 문구를 꺼낼 때는 **반드시 `actionError()`**. `DomainError` 계열(`ConflictError` `ForbiddenError` `PolicyError`)만 문구가 나가고, 나머지는 대체 문구가 된다 — DB 오류·이메일·전화번호가 응답에 실리지 않는다.
- 저장소·도메인에서 화면에 보여줄 문구는 `throw new DomainError("…", { code, status })`. 한글 문구를 일반 `Error` 로 던지면 화면에서 사라진다. 설정·암호문 같은 내부 오류는 일반 `Error` 로 둔다.
- `tests/action-messages.test.ts` 가 저장소·도메인의 한글 `throw new Error(` 와 Action 의 `ZodError`·`.parse()`·예외 `message` 노출을 막습니다.

## 명령어

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run verify` | 타입 검사 + 린트 + 테스트 (커밋 전에 돌리세요) |
| `npm run lint` | ESLint (오류 0 · 경고 상한) — Prettier 는 설정만 있고 전체 서식은 아직 돌리지 않았다 (`claude/README.md §9`) |
| `npm run test:e2e` | 브라우저 E2E (Playwright · `tests/e2e/`). **로컬 일회용 DB 에서만** 돈다 — `TEST_LOCAL_DATABASE=true` + localhost 가 아니면 시작하지 않는다. `next build` 후 3107 포트로 띄운다(`E2E_SKIP_BUILD=1` 로 빌드 생략). 처음 한 번 `npx playwright install chromium`. `verify` 에는 들어 있지 않다 |
| ~~`npm run db:push`~~ | 🔴 **막혀 있습니다.** RLS 가 걸린 DB 에 쓰면 정책이 전부 지워집니다 → `08` §13.1.4 |
| `npm run db:setup` | 적용 이력(`schema_migration`)에 없는 `drizzle/00NN_*.sql` 을 파일별 트랜잭션으로 적용 → RLS 정책(`0001`) → 권한(`0002`) → 검사. 빈 DB 도 이것 하나로 만든다 · 정책 수는 `scripts/lib/migrations.ts` 의 `EXPECTED_POLICIES` |
| `npm run db:status` | **읽기 전용** — 대상 DB 가 저장소 SQL·정책 수·RLS/FORCE·앱 역할과 같은지. 배포 전 게이트 (`10-operations.md §4.4`) |
| `npm run admin:status` | **읽기 전용** — 관리자 수·활성·미사용 복구 코드·살아 있는 세션 수 (`§10`) |
| `npm run admin:reset-password` | 관리자 비밀번호 재설정 — **소유자 연결**. 화면에 보이지 않게 두 번 입력 · 모든 관리자 세션과 대기 코드 폐기. 앱에는 재설정 화면이 없다 (D-091) |
| `npm run backup:tools -- snapshot\|ledger\|manifest\|verify` | 백업 직전 스냅숏 · 삭제 원장 · 덤프 SHA-256 manifest · 복원 전 무결성 확인 (`§3.6`) |
| `npm run restore:verify` | 격리 복원 DB 검사 · `--apply` 로 삭제 원장·전화번호 파기 재적용 (확인 문자열 필요 · `§3.6`) |
| `npm run db:setup -- --baseline` | 이 방식을 처음 쓰는 기존 DB 에 한 번. 반영된 SQL 을 실행하지 않고 기록만 (`--baseline=0009` 는 0009 까지만 기록하고 0010 부터 적용) |
| `npm run db:role` | 앱 역할 비밀번호 설정 · 권한 재적용 · BYPASSRLS 확인 |
| ~~`npm run db:generate`~~ | 막혀 있다. 스키마 SQL 을 참고하려면 `npm run db:generate:review` (git 에 안 잡히는 `node_modules/.cache/boothbell-drizzle-review` 에 출력) |
| `npm run db:studio` | DB 내용 브라우저로 보기 |

## 설계 문서 — `claude/docs/`

| 문서 | 내용 |
|---|---|
| [`02-money.md`](claude/docs/product/02-money.md) | 자금 구조 · 법적 근거 |
| [`04-tenancy-security.md`](claude/docs/product/04-tenancy-security.md) | 권한 매트릭스 · 격리 |
| [`05-data-model.md`](claude/docs/product/05-data-model.md) | 스키마 · 동시성 · RLS |
| [`06-flows.md`](claude/docs/product/06-flows.md) | 상태 머신 · 사용자 흐름 |
| [`07-screens.md`](claude/docs/product/07-screens.md) | 화면 25개 명세 |
| [`08-architecture.md`](claude/docs/product/08-architecture.md) | 인프라 · 규모 산정 · 구축 절차 |
| [`design/`](claude/docs/design/) | 색 · 타이포 · 레이아웃 · 상태 |
| [`목업 40개`](claude/docs/mockup/부스벨-전체화면.html) | 화면 목업 40개 |
