# 부스벨 — 작업 진입점

축제 부스를 위한 주문 키오스크. 손님이 태블릿에서 직접 주문하고 **부스 계좌로 바로 송금**하거나 부스에 현금을 낸다.

> **부스벨은 손님 돈을 받지도, 보관하지도, 대신 보내지도 않는다.**
> 편의가 아니라 법적 제약이다 — 자금을 중개하면 미등록 전자금융업이 된다.
> 이 원칙을 깨는 기능은 어떤 이유로도 넣지 않는다. → [`docs/02-money.md`](claude/docs/product/02-money.md)

## 작업 흐름 (상세: [claude/README.md](claude/README.md))

```
① 계획(+브랜치 방식 확인) → ② 작업 → ③ 검증 → ④ 작업완료 보고서 → ⑤ 안전 검토 → ⑥ 커밋 → ⑦ 푸시
```

새 작업은 `claude/in-progress/{YYYY-MM-DD}_{작업명}/` 폴더를 만들고
`claude/templates/`의 문서를 복사해서 **계획부터** 쓴다. 코드를 먼저 건드리지 않는다.

```bash
mkdir -p "claude/in-progress/$(date +%F)_작업명"
cp claude/templates/0*.md "claude/in-progress/$(date +%F)_작업명/"
```

**"문서만" / "계획만" 요청이면 코드는 한 줄도 건드리지 않는다.**
PR 생성·머지·배포는 사용자 몫이다.

## 현재 작업

진행 중인 작업 목록은 **[`claude/in-progress/README.md`](claude/in-progress/README.md)** 한 곳에서 관리한다. 여기에 따로 적지 않는다.
완료 목록은 [`claude/done/README.md`](claude/done/README.md) 다.

> 코드 구조는 [`claude/docs/전체구조_코드.md`](claude/docs/전체구조_코드.md) 를 먼저 본다.
> DB 재구축 명령은 [`08-architecture.md` §13.3](claude/docs/product/08-architecture.md) 이 최신이다 (인프라 가이드의 `drizzle-kit push` 단계는 더 이상 쓰지 않는다).
> 인프라 구조·재구축·사고 대응은
> [`인프라 가이드`](claude/done/2026-09/2026-W37_%2809.07-09.13%29/2026-09-09_인프라_구성_Supabase_Vercel/05_인프라_가이드.md) 를 본다.

## 프로젝트 상태

| 항목 | 상태 |
|---|---|
| 설계 문서 · 목업 | 완료 — 화면 25개 · 목업 40개(아트보드 91) |
| 프로젝트 뼈대 | 완료 — 빌드 통과 · 라우트 목록은 `claude/docs/전체구조_코드.md` §4 |
| DB 스키마 | 테이블 정의 정본은 `lib/db/schema.ts` · SQL 은 `drizzle/0000`~`0018` (빈 DB 재현 가능 · 적용 이력 `schema_migration`) · 개발 DB `boothbell-dev` baseline 완료 (2026.09.14) · `0011`~`0014` 적용 · **`0015` 적용 (2026.09.16 · 적용 전 백업·스냅숏 대조 · 데이터 손실 0)** · **`0017` 가입 코드(D-092) 적용 (2026.09.16 · 백업·스냅숏 대조 · 데이터 손실 0 · 코드 배포 전)** · **`0018` 가입 학교 선택(D-093) 적용 (2026.09.16 · 백업·스냅숏 대조 · 데이터 손실 0)** |
| RLS 정책 | 정책 수 정본은 `scripts/lib/migrations.ts` 의 `EXPECTED_POLICIES` · 격리 테스트 `tests/isolation.test.ts` · 최소권한 `tests/rls-least-privilege.test.ts` · 경화 `tests/rls-hardening.test.ts` · 읽기 전용 점검 `npm run db:status` |
| 인증 | **완료** (2026.09.10) — A1 가입(2026.09.16 D-092 메일 6자리 코드 · A4 없앰) · A2 로그인(실패 이유 구분) · A3 재설정(Resend) · `/app` 보호 · 흐름 테스트 12개 · 관리자 2단계는 **이메일 6자리 코드** (2026.09.16 · D-091 · 배포·운영 적용·관리자 1명 등록·첫 로그인 확인 완료) |
| UI 컴포넌트 | **15개** — 자체 6 + shadcn 9 · 쓰지 않던 drawer·tabs·table·chart·collapsible 은 2026.09.14 제거 |
| API | `app/api/` — health · health/jobs(외부 heartbeat) · 그로블 웹훅 · cron 6종 (`vercel.json` · 실행마다 `ops_job_run`) · 그 밖에 `/app/report/export` · `/k/status` |
| 운영 준비 | 2026.09.15 `develop` 병합 — 브라우저 E2E · 관리자 런북 · 보존 기한 파기·경보 · 복구 도구 · 출시 게이트 (`10-operations.md` §3.6 · §4.4 · §10 · §11) · 2026.09.16 `main` 배포·운영 DB 적용 완료 · **경보 채널·외부 heartbeat·Resend 도메인 인증은 사용자 대기** · 관리자 1명 등록 완료(2026.09.16) → `claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_운영_검증_관리자_보존_복구!/04_작업완료_보고서.md` |
| 화면 내용 | 공개·인증·부스 어드민·키오스크·슈퍼어드민 화면 구현 · 결제 실연동·Storage·실제 문자 발송은 미완(fail-closed) · 상세는 `claude/done/README.md` |
| Supabase | `jongtaelab/boothbell-dev` · `ap-northeast-2` |
| Vercel | `jongtaelab/boothbell` · `icn1` · Pro 체험판 |
| 브랜치 | `main` = **배포** · `develop` = 작업 (2026.09.09 전환) |

## 검증

```bash
npm run verify    # 타입 + 테스트 — 커밋 전에 반드시
npm run build     # 빌드
```

## 조심할 것

| 상황 | 왜 |
|---|---|
| `withBooth()` 밖에서 `db` 직접 사용 | **격리가 조용히 깨진다.** 에러 없이 남의 부스 데이터가 보인다 |
| `DATABASE_URL` 을 `postgres` 역할로 | **Supabase 의 postgres 는 BYPASSRLS.** 정책이 있어도 전부 우회한다 → `npm run db:role` |
| 새 테이블 추가 | 새 번호 `drizzle/00NN_*.sql` 로 **직접 쓰고** `0001_rls.sql` 에 정책, `lib/db/schema.ts` 에도 정의한다(드리프트 테스트가 대조). 안 넣으면 그 테이블은 격리가 없다 → `npm run db:setup` |
| **이미 적용된 `drizzle/*.sql` 수정** | 적용 이력의 checksum 이 달라져 `db:setup` 이 멈춘다. 바꿀 내용은 **새 번호 파일**로 쓴다 |
| 기존 DB 에 `db:setup -- --baseline` | 실행하지 않고 "반영됨" 으로 기록한다. **그 DB 에 실제로 반영된 번호까지만** — 운영에 `0010` 이 없으면 `--baseline=0009` |
| **`db:push` (drizzle-kit push)** | 🔴 **RLS 정책을 전부 지우고 RLS 를 끈다.** 확인 창도 없다. 그래서 막아뒀다 → `08` §13.1.4 |
| 인증 경로에서 `withSystem` | 인증 격리 예외는 `lib/auth/system.ts` 의 `AUTH_EXCEPTIONS` **7개뿐**이다. 늘리려면 먼저 문서에 이유를 쓴다 (테스트가 막는다) |
| 화면·Server Action 의 권한 | `proxy.ts` 는 쿠키 유무만 본다. **데이터를 읽고 쓰는 곳마다 `requireAccount()` / `requireOwner()`** |
| 문자 발송 코드 실행 | **실제로 나가고 과금된다.** 사용자 승인 없이 실행하지 않는다 |
| 관리자 인증 코드·알림 메일 | **실제로 나간다.** 관리자 로그인·복구 코드 재발급·비밀번호 변경은 모두 메일을 보낸다 (2026-09-16 D-091). 테스트는 반환값으로 코드를 받는다 — 발송 0 |
| 메일 발송 (Resend) | 실제로 나간다. 도메인 인증 전에는 가입 이메일로만 간다. 테스트는 `fetch` 를 가짜로 |
| `DATABASE_URL`이 운영일 때 `db:setup`·`db:role` | 운영 스키마·권한이 바뀐다. 사용자 확인 없이 **금지** |
| `main`에 직접 커밋·푸시 | **배포 브랜치다.** `develop`에서 작업하고 PR은 사용자가 연다 |
| 전화번호를 로그에 | 남기지 않는다. 마감 후 7일 파기 · 부스 운영자 외에는 반환하지 않는 것이 원칙 |

## 문서

- [`claude/README.md`](claude/README.md) — 작업 규칙 (단일 진실)
- [`claude/docs/`](claude/docs/) — **설계 문서 전부** (product · design · mockup · archive)
- [`claude/docs/전체구조_코드.md`](claude/docs/전체구조_코드.md) — **지금 코드가 어떻게 생겼나** (계층 · 라우트 · 모듈 · 테스트)
- [`claude/guides/`](claude/guides/) — AI 협업 방식
- [`claude/templates/`](claude/templates/) — 문서 뼈대 5종
- [`claude/in-progress/`](claude/in-progress/) — 진행 중
- [`claude/pending/`](claude/pending/) — 중단
- [`claude/done/`](claude/done/) — 완료 (**수정 금지**)
- [`README.md`](README.md) — 코드 규칙 · 빠른 시작

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
