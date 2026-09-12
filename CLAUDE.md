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

- [ ] ⬜ [2026-09-10_한계정_여러부스_검토](claude/in-progress/2026-09-10_한계정_여러부스_검토/) — 검토 완료 · 1계정=1부스 유지 제안

**다음 작업: 화면 내용** — 로그인이 생겼으니 `requireAccount()` → `withBooth()` 로 데이터를 읽는다. 순서: B4 설정 → B3 메뉴 → B5·K0 기기 → 키오스크.

> 인프라는 끝났다. 구조·재구축·사고 대응은
> [`인프라 가이드`](claude/done/2026-09/2026-W37_%2809.07-09.13%29/2026-09-09_인프라_구성_Supabase_Vercel/05_인프라_가이드.md) 를 본다.

## 프로젝트 상태

| 항목 | 상태 |
|---|---|
| 설계 문서 · 목업 | 완료 — 화면 25개 · 목업 40개(아트보드 91) |
| 프로젝트 뼈대 | 완료 — 라우트 25개 골격, 빌드 통과 |
| DB 스키마 | **DB 적용 완료** — 테이블 **14개** (`boothbell-dev` · 서울) · 2026.09.10 `session`·`password_reset` |
| RLS 정책 **42개** | **적용·검증 완료** — 격리 테스트 14개 · 컬럼 권한으로 세션 위조 차단 |
| 인증 | **완료** (2026.09.10) — A1 가입 · A2 로그인 · A3 재설정(Resend) · `/app` 보호 · 흐름 테스트 12개 |
| UI 컴포넌트 | **20개** — 자체 6 + shadcn 14 (2026.09.09 도입) |
| API | 4개 — health · 그로블 웹훅 · cron 2종 |
| 화면 내용 | 인증 3개(A1·A2·A3)만 동작 · 나머지는 골격 |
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
| 새 테이블 추가 | `drizzle/000N_*.sql` 로 **직접 쓰고** `0001_rls.sql`에 정책을 넣는다. 안 넣으면 그 테이블은 격리가 없다 → `npm run db:setup` |
| **`db:push` (drizzle-kit push)** | 🔴 **RLS 정책을 전부 지우고 RLS 를 끈다.** 확인 창도 없다. 그래서 막아뒀다 → `08` §13.1.4 |
| 인증 경로에서 `withSystem` | 격리 예외는 `lib/auth/system.ts` 의 **5개뿐**이다. 늘리려면 먼저 문서에 이유를 쓴다 (테스트가 막는다) |
| 화면·Server Action 의 권한 | `proxy.ts` 는 쿠키 유무만 본다. **데이터를 읽고 쓰는 곳마다 `requireAccount()` / `requireOwner()`** |
| 문자 발송 코드 실행 | **실제로 나가고 과금된다.** 사용자 승인 없이 실행하지 않는다 |
| 메일 발송 (Resend) | 실제로 나간다. 도메인 인증 전에는 가입 이메일로만 간다. 테스트는 `fetch` 를 가짜로 |
| `DATABASE_URL`이 운영일 때 `db:setup`·`db:role` | 운영 스키마·권한이 바뀐다. 사용자 확인 없이 **금지** |
| `main`에 직접 커밋·푸시 | **배포 브랜치다.** `develop`에서 작업하고 PR은 사용자가 연다 |
| 전화번호를 로그에 | 남기지 않는다. 마감 후 7일 파기 · 부스 운영자 외에는 반환하지 않는 것이 원칙 |

## 문서

- [`claude/README.md`](claude/README.md) — 작업 규칙 (단일 진실)
- [`claude/docs/`](claude/docs/) — **설계 문서 전부** (product · design · mockup · archive)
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
