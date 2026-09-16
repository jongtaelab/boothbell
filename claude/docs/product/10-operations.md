# 10. 운영 · 관측

> **부스벨 (BoothBell)**

> **축제는 하루에 끝난다.** 그날 장애가 나면 다음 기회는 1년 뒤다.
> 이 문서의 목적은 **사고를 빨리 알아채고 빨리 되돌리는 것**이다.

---

## 1. 로깅

### 1.1 원칙

| 원칙 | 이유 |
|---|---|
| 구조화 로그 (JSON) | 검색·집계 가능 |
| 요청마다 `request_id` | 흐름 추적 |
| `booth_id`를 항상 포함 | 어느 팀 문제인지 즉시 파악 |
| **개인정보·비밀은 절대 기록하지 않음** | §1.3 |
| 로그 레벨 구분 | 노이즈 억제 |

### 1.2 기록 대상

| 레벨 | 대상 |
|---|---|
| `error` | 처리되지 않은 예외, 5xx, DB 오류, 외부 연동 실패 |
| `warn` | 4xx 중 이상 징후, 재시도, 속도 제한 발동, 상태 전이 거부 |
| `info` | 주문 생성·상태 변경, 로그인, 구독 변경, 기기 페어링 |
| `debug` | 개발 환경만 |

### 1.3 절대 로그에 남기지 않는 것

```
비밀번호 · 비밀번호 해시
세션 토큰 · 기기 토큰 (해시도 금지)
2FA 시크릿 · 복구 코드
계좌번호 (평문·암호문 모두)
입금자명 (Phase 2)
전체 요청 본문 (필터링 없이)
```

**로그는 감사 로그보다 접근 통제가 약하다.** 민감 정보를 넣으면 유출 경로가 하나 더 생긴다.

> **손님 전화번호는 특히 주의한다.** 발송 실패 로그에 번호를 찍는 실수가 가장 흔하다.
> 실패 사유만 남기고 번호는 절대 남기지 않는다. → [11 §2.2.1](11-legal-privacy.md)

### 1.4 감사 로그와의 구분

| | 시스템 로그 | 감사 로그 |
|---|---|---|
| 목적 | 디버깅 | **책임 추적** |
| 저장 | 로그 서비스 | **DB 테이블** |
| 보존 | 30일 | **1년** |
| 조회 | 슈퍼어드민만 | 슈퍼어드민 + **해당 부스** |
| 상세 | [04 §5](04-tenancy-security.md) | [04 §5](04-tenancy-security.md) |

---

## 2. 모니터링

### 2.1 지표

| 분류 | 지표 | 정상 범위 |
|---|---|---|
| 가용성 | 5xx 비율 | < 0.1% |
| 성능 | API p95 응답 시간 | < 300ms |
| 성능 | 주문 생성 p95 | < 500ms |
| DB | 커넥션 사용률 | < 70% |
| DB | 느린 쿼리 (>1s) | 0건 |
| 비즈니스 | 분당 주문 수 | — (추세) |
| 비즈니스 | 마감 시 미결제 취소 비율 | < 20% |
| **정합성** | **대기번호 중복** | **0** |
| **정합성** | **멱등키 중복** | **0** |
| 기기 | 오프라인 주문 키오스크 수 | 0 |
| 기기 | **오프라인 호출 디스플레이 수** | 0 |
| 결제 | **마지막 웹훅 수신 후 경과 시간** | 24시간 미만 |
| 인프라 | **Vercel 월 edge request 사용량** | 한도의 80% 미만 |
| 인프라 | **Supabase 커넥션 사용률** | 70% 미만 |
| 인프라 | **Supabase 플랜 상태** | 축제 시즌엔 Pro |
| **알림** | **계정 전체 일일 발송량** | **500건 미만** (개인 계정 한도) |
| **알림** | **부스별 한도 소진 수** | 0개 |
| **알림** | **알리고 잔액** | 1,000건 이상 여유 |
| **알림** | 발송 실패율 | 5% 미만 |

### 2.2 정합성 감시 — 매시간 자동 실행

> **버그는 조용히 데이터를 망가뜨린다. 사람이 알아채기 전에 시스템이 알아채야 한다.**

```sql
-- 1. 대기번호 중복
SELECT booth_id, service_date, queue_number, COUNT(*)
FROM "order" GROUP BY 1,2,3 HAVING COUNT(*) > 1;

-- 2. 금액 불일치
SELECT o.id FROM "order" o
JOIN (SELECT order_id, SUM(subtotal) s FROM order_item GROUP BY 1) i
  ON i.order_id = o.id
WHERE o.total_amount <> i.s;

-- 3. 고아 주문항목
SELECT oi.id FROM order_item oi
LEFT JOIN "order" o ON o.id = oi.order_id WHERE o.id IS NULL;

-- 4. 기기와 주문의 부스 불일치 (격리가 깨졌다는 신호)
SELECT o.id FROM "order" o
JOIN kiosk k ON k.id = o.kiosk_id
WHERE o.booth_id <> k.booth_id;

-- 5. 주문항목과 주문의 부스 불일치
SELECT oi.id FROM order_item oi
JOIN "order" o ON o.id = oi.order_id
WHERE oi.booth_id <> o.booth_id;

-- 6. 파기 기한이 지났는데 남아 있는 전화번호 (파기 잡 실패 신호)
SELECT o.id FROM "order" o
JOIN business_day d ON d.booth_id = o.booth_id AND d.service_date = o.service_date
WHERE o.phone_enc IS NOT NULL
  AND COALESCE(d.phone_purge_at, o.created_at + interval '7 days') < now();

-- 7. 열린 영업일이 2개 이상인 부스 (부분 유니크 인덱스가 막아야 한다)
SELECT booth_id FROM business_day
WHERE closed_at IS NULL GROUP BY 1 HAVING COUNT(*) > 1;
```

**하나라도 0행이 아니면 즉시 알림.** 4·5번은 격리가 깨졌다는 신호이므로 최우선 대응이다.
6번은 파기 잡을 즉시 재실행한다 — 개인정보 보유 기간 위반이 되는 문제다.

### 2.2.1 구현 상태 (2026.09.09)

§2.2 의 쿼리 7종은 **`/api/cron/integrity` 에 구현돼 있다.** 매시간 돈다.

| | |
|---|---|
| 구현 | `lib/db/repo/system.ts` `checkIntegrity()` |
| 스케줄 | `vercel.json` — `0 * * * *` |
| 인증 | `CRON_SECRET` (없으면 503 — 열어두지 않는다) |
| 4·5 번 위반 | 응답의 `isolationBroken: true` · 로그 `severity: critical` |
| ~~**알림**~~ | ~~없다~~ → **2026.09.15 경보 연결** — 격리 위반 critical · 그 밖의 위반 high 로 `ops_alert` 에 남기고 설정된 채널로 보낸다 (§11) |

> ~~감지는 하는데 알릴 곳이 없다.~~ 2026.09.15 부터 경보 원장·채널 adapter 가 있다. **실제 수신 채널(`OPS_ALERT_WEBHOOK_URL`)은 아직 설정하지 않았다** — 설정 전까지는 구조화 로그와 `ops_alert.delivery_error = NO_CHANNEL` 로만 남는다.

### 2.3 알림

| 심각도 | 조건 | 전달 | 대응 시간 |
|---|---|---|---|
| **긴급** | 서비스 다운, 정합성 위반, 격리 위반 | 푸시 + SMS | 즉시 |
| 높음 | 5xx 급증, **DB 커넥션 80%**, 주문 생성 실패율 5%, **웹훅 24시간 무수신**, **알리고 잔액 부족** | 푸시 | 15분 |
| 보통 | 결제 웹훅 실패, 구독 만료 임박 | 이메일 | 당일 |
| 낮음 | 오프라인 기기, 30분간 주문 없는 부스, **알림 한도 소진** | 대시보드 | — |

### 2.4 축제 당일 모드

축제 당일에는 **감시 주기를 높인다.**

- 정합성 감시: 매시간 → **10분마다**
- 슈퍼어드민 대시보드 상시 열어둠
- 알림 임계값 하향
- **배포 금지** (§4.2)

---

## 3. 백업 · 복구

### 3.1 백업

> **2026.09.09 정정.** 아래 표는 무료 플랜에 없는 백업을 있다고 적고 있었다.
> **무료 플랜에는 자동 백업이 아예 없다.** Pro 가 일 1회·7일이다. → [08 §5.2](08-architecture.md)
> 장애 런북(§5)이 없는 백업을 세고 있으면, 축제 당일에 복구할 수 있다고 믿다가 그 자리에서 알게 된다.

| 항목 | 주기 | 보존 |
|---|---|---|
| DB 자동 백업 — **무료 플랜** | **없음** | **없음** ← 축제 기간에 무료를 쓸 수 없는 이유 |
| DB 자동 백업 — **Pro** | 일 1회 (Supabase 제공) | **7일** |
| **축제 전날 수동 백업** | **1회** | **30일**. 영구 보존 금지 |
| **축제 당일 시간별 백업** | **1시간마다** | 30일 |
| 업로드 파일 (QR) | 일 1회 | 30일 |

### 3.2 축제 당일 시간별 백업이 필요한 이유

일 1회 백업만 있으면, 저녁 9시에 사고가 나서 복구할 때 **그날 매출 전체가 사라진다.**
축제는 하루짜리 이벤트라 그 데이터가 전부다.

```
축제 당일 자동 실행

매시 정각  →  주문·주문항목 스냅샷을 별도 저장소로 export
              (전체 DB 백업이 아니라 해당 부스 데이터만)
```

### 3.3 복구 목표

| 항목 | 목표 |
|---|---|
| RTO (복구 소요) | 30분 이내 |
| RPO (허용 데이터 손실) | 1시간 (축제 당일), 24시간 (평시) |

### 3.4 복구 리허설

> **한 번도 복원해보지 않은 백업은 백업이 아니다.**

축제 2주 전에 **실제로 복원해본다.**

```
[ ] 백업 파일 다운로드
[ ] 별도 DB에 복원
[ ] 주문 건수·매출 합계가 원본과 일치하는지 확인
[ ] 소요 시간 측정 → RTO 목표와 대조
[ ] 절차를 런북에 기록
```

→ 2026.09.15 부터 위 체크리스트는 **§3.6 의 명령 8단계**로 한다 (스냅숏 대조·삭제 재적용·격리 테스트까지).

### 3.5 탈퇴 데이터가 백업에서 되살아나지 않게 한다

백업 안의 행은 활성 DB에서 즉시 지워도 백업 보존 기한까지 남을 수 있다. 이것을 숨기지 않고 처리방침에 알린다.
대신 백업을 복원할 때 **탈퇴한 부스를 서비스에 다시 노출하지 않는 절차**가 필요하다.

1. 탈퇴 완료 시 이메일 등 직접 식별정보 없이 `booth_id`·완료 시각을 **DB 백업과 분리된 삭제 원장**에 기록한다.
2. 백업은 격리된 새 DB에만 복원하고 외부 트래픽을 열지 않는다.
3. 삭제 원장을 적용해 탈퇴 부스의 활성 데이터와 Storage 객체를 다시 삭제한다.
4. T-69(탈퇴 부스 0행)를 확인한 뒤에만 서비스 DB로 승격한다.
5. 자동·수동·시간별 백업은 각각 정해진 기한에 만료시킨다. **"혹시 몰라 영구 보관"하지 않는다.**

법정 보존 거래기록은 일반 백업으로 보존하지 않는다. 별도 권한의 `legal_billing_record`에 필요한 최소 항목만 두고
기한별 파기한다 ([11 §4.4](11-legal-privacy.md)).

### 3.6 복구 절차와 도구 (2026.09.15)

> 도구: `npm run backup:tools -- snapshot|ledger|manifest|verify` · `npm run restore:verify` · `npm run db:status`
> 테스트: `tests/restore-scripts.test.ts` (빈 DB 두 개에서 스냅숏 → 복사 → 백업 뒤 탈퇴 → 검사 → 재적용)
> **복원은 서비스 중인 DB 위에 하지 않는다.** 대시보드의 "같은 프로젝트로 복원" 은 현재 데이터를 덮어쓸 수 있으므로 쓰지 않는다.

**백업할 때 (축제 전날 수동 · 당일 시간별)** — 운영 `DIRECT_URL` 로, 모두 읽기 전용이다

```bash
npm run backup:tools -- snapshot ./backup/2026-09-30T0900Z.snapshot.json
pg_dump "$DIRECT_URL" --schema=public -Fc --no-owner --no-privileges -f ./backup/2026-09-30T0900Z.dump
npm run backup:tools -- manifest ./backup/2026-09-30T0900Z.dump
npm run backup:tools -- ledger ./ledger/2026-09-30T0900Z.ledger.json
```

- 덤프·스냅숏·manifest 는 암호화 저장소에, **삭제 원장은 그와 다른 곳**에 둔다 (§3.5-1). 파일은 0600 · 덮어쓰지 않는다.
- 삭제 원장은 **복원 직전에도 한 번 더** 운영 DB 에서 내보낸다 — 백업 뒤에 완료된 탈퇴까지 담기 위해서다.
- `pg_dump` 의 메이저 버전은 서버(Supabase 17)와 같거나 높아야 한다.

**복원할 때** — 새 격리 DB(새 Supabase 프로젝트 또는 로컬), 외부 트래픽·cron 연결 없음

| # | 명령 | 통과 기준 |
|---|---|---|
| 1 | `npm run backup:tools -- verify <dump>` | ✅ 무결성 (한 바이트라도 다르면 여기서 멈춘다 · DR-01) |
| 2 | 새 DB 생성 → `pg_restore --no-owner --no-privileges --exit-on-error -d "$RESTORE_DIRECT_URL" <dump>` | 오류 0 |
| 3 | 그 DB 를 `DIRECT_URL` 로 `npm run db:setup` → `npm run db:role` | 정책 수 일치 · BYPASSRLS false (권한은 덤프에서 빼고 여기서 다시 준다) |
| 4 | `npm run restore:verify -- --snapshot <snap> --ledger <ledger>` | `ok: true` · `snapshotDiff: {}` (DR-05·06) |
| 5 | `RESTORE_FORBIDDEN_TARGETS="Supabase <운영 ref>,Supabase <운영 ref> (풀러)" RESTORE_TARGET_CONFIRM="<4 가 출력한 target>" npm run restore:verify -- --ledger <최신 ledger> --apply` | `ledgerBoothsRemaining 0` · `integrityViolations []` (DR-03·04·07) |
| 6 | 그 DB 로 `DATABASE_URL`/`DIRECT_URL` 을 바꿔 `npx vitest run tests/isolation.test.ts tests/rls-least-privilege.test.ts tests/rls-hardening.test.ts tests/admin-database.test.ts tests/schema-drift.test.ts` | 전부 통과 (DR-08) — 원격이면 `TEST_DB_ALLOWED_REFS` 에 그 ref |
| 7 | `npm run db:status` | "저장소와 일치 · 격리 설정 이상 없음" |
| 8 | 걸린 시간 기록 (1 시작 → 7 끝) | RTO 30분 이내 · 백업 시각 기준 RPO (DR-09) |

- 하나라도 실패하면 **그 복원본은 서비스로 승격하지 않는다.** 격리한 채 두거나 지운다.
- 승격은 사용자가 한다 — Vercel 환경변수의 DB 주소를 바꾸고 §4.5 smoke.

**리허설 기록**

| 날짜 | 환경 | 데이터 | 1→5 걸린 시간 | 결과 |
|---|---|---|---|---|
| 2026-09-15 | 로컬 Postgres 17 (Homebrew) · `pg_dump -Fc`/`pg_restore` | 부스 2 · 주문 251 · 덤프 162KB · 백업 뒤 부스 탈퇴 1건 | 약 26초 (명령 사이 대기 포함) | 스냅숏 일치 · 재적용 전 탈퇴 부스 1·기한 지난 번호 1 **되살아남 확인** → `--apply` 뒤 0 · 격리/RLS/관리자 테스트 51개 통과 · `db:status` 일치 · `--apply` 확인 문자열 없음/금지 대상 거부 · FORCE 누락 시 `db:status` 실패 |
| — | **Supabase 새 프로젝트 · 실제 운영 크기** | — | **미실시** | Pro 전환·복원 프로젝트 예산(결정 O4) 뒤 사용자가 실행 |

---

## 4. 릴리스

### 4.1 절차

```
1. PR 생성 → CI 통과 (타입·린트·테스트·격리·동시성)
2. preview 환경에서 수동 확인
3. main 머지 → 자동 배포
4. 배포 후 5분간 오류율·응답시간 관찰
5. 이상 시 즉시 롤백
```

### 4.2 배포 금지 기간

> **축제 당일과 전날에는 배포하지 않는다.**

| 시점 | 정책 |
|---|---|
| 축제 D-2 이전 | 정상 배포 |
| 축제 D-1 | **금지** (긴급 수정만) |
| 축제 당일 | **금지** (서비스 다운급 장애만) |
| 축제 종료 후 | 정상 |

긴급 수정이 불가피하면 **롤백 계획을 먼저 확인하고** 최소 변경만 배포한다.

### 4.3 롤백

- 이전 배포로 즉시 되돌리기
- **마이그레이션이 하위 호환이어야 롤백이 가능하다** ([08 §7.1](08-architecture.md))
- 롤백 후에도 데이터 정합성 검사(§2.2) 재실행

### 4.4 출시 게이트 (2026.09.15) — 하나라도 안 되면 배포하지 않는다

> 코드는 PR·merge·배포를 하지 않는다 (사용자 몫). 아래는 사용자가 PR 을 열기 전·merge 전·배포 뒤에 확인하는 표다.

| # | 게이트 | 확인 방법 | 통과 기준 |
|---|---|---|---|
| G1 | Git | PR 의 대상 commit · GitHub Actions | 대상 commit 고정 · CI 초록 (타입·린트·실 DB 테스트·빌드) · 다른 작업 변경 혼입 0 |
| G2 | 브라우저 | 로컬 `npm run test:e2e` (로컬 일회용 DB) | 26개 전부 통과 · 외부 발송 0 (키를 비운 채 실행된다) |
| G3 | 대상 DB | 대상 `DIRECT_URL` 로 `npm run db:status` (**읽기 전용**) | 반영 안 된 SQL 이 **배포에 필요한 것뿐**이고, 바뀐 SQL 0 · 정책 수 · RLS/FORCE · BYPASSRLS false |
| G4 | DB 적용 | 사용자 승인 뒤 `npm run db:setup` → `npm run db:role` → 다시 `db:status` | "저장소와 일치 · 격리 설정 이상 없음" |
| G5 | 환경 | Vercel → Settings → Environment Variables (값을 화면에 띄우지 않고 **존재만**) | `CRON_SECRET` · `ADMIN_SESSION_SECRET` · `ENCRYPTION_KEY` · `SESSION_SECRET` · `OPS_HEARTBEAT_SECRET` 존재 · `DATABASE_URL` 은 `boothbell_app` · Preview/Production 이 가리키는 DB 확인 |
| G6 | 관리자 | `npm run admin:status` | 관리자 1명 · 활성 · 미사용 복구 코드 5개 이상 (§10.6) |
| G7 | 복구 | 최근 리허설 기록 (§3.6) | 90일 안 · RTO/RPO 목표 이내 · 삭제 재적용 통과 |
| G8 | 변경 금지 | 달력 | 축제 D-1·당일 아님, 또는 긴급 승인 (§4.2) |

**migration 순서** — 새 SQL 은 **추가만** 한다 (테이블·함수·정책 추가). 앱 코드보다 먼저 적용해도 이전 앱이 깨지지 않게 쓴다.
DROP·컬럼 삭제가 필요하면 다음 릴리스로 미룬다 (expand → contract). 2026.09.15 의 `0011`~`0014` 는:

| 파일 | 이전 앱에 주는 영향 | 먼저 적용해도 되나 |
|---|---|---|
| `0011` 살아 있는 관리자 세션 확인 | ⚠️ **이전 앱의 슈퍼어드민 화면이 동작하지 않는다** — 이전 `withSuperadmin` 은 세션 해시를 넘기지 않아 조회는 0행, 조회 감사 기록(`superadmin.read`)은 거부되어 화면이 오류가 난다. 관리자 로그인·로그아웃은 된다 | 관리자 화면이 배포 전까지 멈추는 것을 감수하면 가능. **부스·키오스크·cron 은 영향 없음.** 가장 안전한 순서는 SQL 적용 직후 곧바로 앱 배포 |
| `0012` 부스 보호 필드 | 없음 (이전 앱도 허용된 전이만 쓴다) | 가능 |
| `0013` 함수·세션 경화 | 없음 | 가능 |
| `0014` 운영 원장·보존 | 없음 (이전 앱은 새 테이블을 모른다) · `admin_reveal_contact` 기준이 좁아짐 | 가능 |

**반대 방향(새 앱 + 아직 `0010` 인 DB)은 안전하다 — 실측.** 2026-09-15 `develop` 병합 코드를 `0000`~`0010` 만 적용한 빈 DB 에 붙여 브라우저 E2E 28개가 전부 통과했다 (부스·키오스크·격리·관리자 로그인·세션 폐기 포함). 새 테이블(`ops_*` · `booth_retention`)을 쓰는 곳은 Production cron 뿐이라, 앱을 먼저 배포하고 SQL 을 뒤에 적용해도 된다.
그 사이 기존 cron(전화번호 파기·정합성·탈퇴·문자)은 **실행 기록만 못 남기고 잡은 그대로 수행한다** — 원장 쓰기가 실패해도 잡을 막지 않게 했고, `0010` 만 있는 DB 에서 `purge-phones` 가 실제로 번호를 지우는 것을 확인했다 (로그 `opsLedger: start`). 새 cron 2개(`process-retention` · `monitor-jobs`)는 SQL 적용 전까지 실패(500)한다.
→ **권장 순서: 앱 배포(`main`) → 곧바로 `db:setup` · `db:role` → `db:status` → smoke.** (SQL 을 먼저 넣으면 옛 앱의 관리자 화면이 멈춘다)

### 4.5 배포 뒤 smoke (Production · 5분)

| # | 확인 | 기대 |
|---|---|---|
| S1 | `GET /api/health` | `{"ok":true,"db":true}` |
| S2 | 부스 계정 로그인 → `/app` | 대시보드 표시 · 로그아웃 뒤 다시 `/app` 은 `/login` |
| S3 | 시험 부스 키오스크 `/k/menu` | 메뉴 표시 (실제 주문은 넣지 않거나 시험 부스에서만) |
| S4 | `/admin/login` → 관리자 로그인 → 부스 목록 | 목록이 보인다 (0011 의 세션 확인이 운영에서 동작) |
| S5 | Vercel → Cron Jobs 에서 `monitor-jobs` 수동 Run | 200 · 이후 `GET /api/health/jobs` (heartbeat 비밀) 가 200 |
| S6 | Vercel 함수 로그 5분 | 5xx 0 · `opsAlert` critical 0 |

### 4.6 롤백 판정

| 증상 | 조치 |
|---|---|
| S1~S4 실패 · 5xx 급증 | Vercel → Deployments → 직전 배포 **Promote/Instant Rollback** → §2.2 정합성 수동 실행 |
| 관리자 화면만 오류·0행 | 앱이 0011 이전 코드인지 확인 → 새 배포로 올리거나, 급하면 관리자 조회를 미룬다 (부스 운영 영향 없음) |
| 새 cron(`process-retention`·`monitor-jobs`) 이상 | `vercel.json` 에서 그 schedule 만 빼고 재배포. 라우트는 `CRON_SECRET` 없이는 503 이라 열리지 않는다 |
| 파기 과다 의심 | **파기 cron 일시 중지 → 원인 확인.** 이미 지운 개인정보를 백업에서 되살리지 않는다 |
| SQL 적용 뒤 오류 | 적용한 SQL 을 되돌리지 않고 **되돌리는 새 번호 파일**을 쓴다. 테이블·함수는 바로 DROP 하지 않는다 |

---

## 5. 장애 런북

> **축제 현장에 인쇄해서 지참한다.** 당황한 상태에서 판단하지 않기 위해서다.

### 5.0 Supabase 무료 플랜 일시 중지 — 조용히 죽는 사고

```
증상: 어느 날 갑자기 전체 서비스가 응답하지 않음. 배포한 적도 없는데.
원인: 무료 플랜은 1주일 미사용 시 프로젝트가 자동 일시 중지된다

1. Supabase 대시보드에서 프로젝트 상태 확인
2. [Restore] 로 복구 (데이터는 보존된다)
3. 재발 방지 — 주 1회 cron 헬스체크가 도는지 확인
4. 축제 시즌이면 Pro로 상향
```

> **축제 시즌 사이에 몇 달 쉬다가 당일에 죽는 것이 최악의 시나리오다.**
> 축제 2주 전 Pro 상향을 정기 점검(§8)에 넣어둔 이유다.
>
> **무료 플랜인 동안에는 자동 백업이 없다.** 이 기간에 데이터가 날아가면 복구 수단이 없다.
> 그래서 개발·검증용 데이터만 무료 프로젝트에 둔다. 실제 부스 데이터는 Pro 로 올린 뒤에 받는다.

### 5.0.1 DB 커넥션 고갈

```
증상: 간헐적 5xx, "too many connections"

1. Supabase 대시보드에서 커넥션 사용률 확인
2. Supavisor(transaction mode) 연결 문자열을 쓰고 있는지 확인
   ← direct 연결을 쓰고 있으면 이게 원인이다
3. 트랜잭션 밖에서 DB에 접근하는 코드가 있는지 확인 (D-024)
4. 인스턴스 상향 검토
```

### 5.0.2 문자가 안 감

```
증상: 완료 처리했는데 손님에게 문자가 안 옴

1. 알리고 잔액 확인          ← 선불이다. 소진되면 즉시 중단
2. 일일 발송 한도 확인        ← 개인 계정 계정 전체 500건
3. 알리고 공지사항 확인       ← 통신사 지연 장애를 공지로 올린다
4. notify_status 분포 확인    ← failed / skipped 비율

★ 어느 경우든 주문·호출 디스플레이는 정상이다.
   부스에 "호출 화면을 안내해 주세요"라고 알린다.
   서비스가 멈춘 것이 아니라는 점을 반드시 함께 전달한다.
```

> **알리고 고객센터는 평일 10:00~17:00뿐이다.** 축제는 목~토 저녁이 많다.
> 그래서 문자는 처음부터 보조 수단으로 설계했다 ([DECISIONS D-029](DECISIONS.md)).
> **주말 저녁에 문자가 죽어도 당황할 필요가 없다.**

### 5.1 서비스 전체 다운

```
1. 상태 확인      Supabase / Vercel 상태 페이지
2. 원인 분류      외부 장애인가, 우리 배포인가
3-a. 우리 배포 → 즉시 롤백
3-b. 외부 장애 → 복구 대기 + 팀들에게 공지
4. 팀 안내       "종이로 임시 접수, 복구 후 일괄 입력" 안내 발송
5. 복구 후       정합성 검사(§2.2) 실행
```

### 5.2 특정 팀만 주문이 안 됨

```
1. 영업일 확인             [영업 시작]을 안 눌렀나? (키오스크가 「곧 시작해요」면 이것)
2. 구독 상태 확인          만료?
3. 키오스크 토큰 확인       해제됨? 만료됨?
4. 기기 last_seen_at 확인   기기 네트워크 문제?
5. 부스 status 확인         setup 상태에 머물러 있나?
6. 해당 부스 최근 오류 로그  request_id로 추적
```

### 5.3 대기번호 중복 발생 (긴급)

```
1. 즉시 §2.2-1 쿼리로 범위 파악
2. 해당 부스 운영자에게 즉시 연락 (금액으로 매칭하도록 안내)
3. 중복 주문에 payer_memo로 구분 기록
4. 원인 파악 전까지 해당 부스 키오스크를 1대로 축소 안내
5. 사후 원인 분석 필수 — 이건 재발하면 안 되는 사고
```

### 5.4 부스 격리 위반 의심 (최고 긴급)

```
1. 즉시 §2.2-4 쿼리 실행
2. 감사 로그에서 해당 시각 조회 기록 확인
3. 위반이 확인되면 → 해당 엔드포인트 즉시 차단 (기능 플래그)
4. 영향 범위 산정 (어느 부스 데이터가 어디로 노출됐나)
5. 수정·배포·검증
6. 영향받은 팀에 통지  ← 숨기지 않는다
```

### 5.5 결제했는데 활성화가 안 됨

```
1. 결제 내역 확인 (그로블 대시보드)
2. 웹훅 수신 로그 확인
3. 확인되면 슈퍼어드민에서 라이선스 수동 발급
4. 감사 로그에 사유 기록
```

### 5.6 태블릿 고장·분실

```
1. 어드민 B6에서 해당 기기 [해제]
2. 새 기기에 페어링 코드 발급
3. 분실이면 즉시 해제 (토큰 무효화)
```

### 5.7 탈퇴가 처리 중에서 멈춤

```
1. withdrawal_request의 status·purge_at·last_error_code만 확인
2. pending     → 유예 중. purge_at 전에는 사용자 복구 가능
3. processing  → 다른 processor가 처리 중이므로 수동 DB 변경 금지
4. failed      → 다음 cron에서 멱등 재시도
5. completed   → 계정/부스 삭제 완료
```

- 운영자가 부스를 임의로 `active`로 되돌리거나 DB 행을 손으로 지우지 않는다.
- 연결된 구독과 외부 이미지는 요청 전에 차단되므로 운영자가 대신 해지·삭제하지 않는다.
- `processing`이 15분 넘거나 `failed`가 반복되면 높은 우선순위로 알린다.
- 탈퇴자의 이메일·이름을 오류 로그나 작업 원장에 복사하지 않는다. 문의가 오면 요청 ID로 찾는다.
- `completed` 계정을 복구하지 않는다. `pending`만 본인 복구가 가능하다.

---

## 6. 운영 가이드 (팀에게 제공)

**서비스와 별개로 팀에게 제공할 문서.** 온보딩 마찰을 줄이는 핵심 자산이다.

| 문서 | 내용 |
|---|---|
| 5분 시작 가이드 | 가입 → 부스 설정 → 기기 등록 |
| **송금 QR 발급 가이드** | **토스·카카오페이에서 "금액을 비운" 받기 QR 만드는 법.** 그림 포함. 설정 화면에는 경고가 없으므로 **이 가이드가 유일한 안내다** ([DECISIONS D-071](DECISIONS.md)) |
| **영업 시작·마감 요령** | 시작 현금 입력 → 하루 → 마감에서 미결제 정리 · 현금 세기. **마감을 안 하면** 미결제 주문이 남고 전화번호는 주문일 +7일에 지워진다 |
| 현금 받기 | [현금 받음] → 받은 금액 → 거스름돈 확인. 환불은 현금으로 돌려주고 [환불 완료] 체크 ([02 §7.5](02-money.md)) |
| 태블릿 키오스크 잠금 설정 | iOS 안내 접근 / Android 화면 고정 ([04 §4.3](04-tenancy-security.md)) |
| 입금 확인 요령 | 은행 알림 설정, 입금자명 대조 |
| **네트워크 장애 대응** | 종이 임시 접수 양식 + 복구 후 입력 절차 |
| 축제 전날 체크리스트 | 배터리, 충전기, 거치대, 예비 기기, 테스트 주문 |
| 자주 묻는 질문 | 환불(계좌이체·현금), 중복 송금, 늦게 송금한 손님, 마감을 안 하고 퇴근했을 때, 시재가 안 맞을 때 |

### 6.1 종이 임시 접수 양식

**네트워크가 죽었을 때를 대비해 인쇄용 양식을 제공한다.**

```
┌──────────────────────────────────────┐
│  임시 주문 접수                       │
│                                       │
│  번호 │ 메뉴          │ 금액 │ 입금  │
│  ─────┼───────────────┼──────┼────── │
│   T1  │               │      │  ☐    │
│   T2  │               │      │  ☐    │
│   T3  │               │      │  ☐    │
│                                       │
│  복구 후 어드민에 입력하세요           │
└──────────────────────────────────────┘
```

번호에 `T` 접두사를 붙여 **시스템 대기번호와 구분**한다.

---

## 7. 지원

| 채널 | 용도 | 응답 목표 |
|---|---|---|
| 이메일 | 일반 문의 | 24시간 |
| **축제 당일 긴급 연락처** | 장애 | **즉시** |
| 도움말 문서 | 셀프 해결 | — |

**축제 당일에는 긴급 연락처를 열어두고 대기한다.**
현재 운영 지원 범위는 1인이 감당 가능한 규모로 제한한다. 실제 문의량과 장애 대응량이 늘면 담당 체계를 재설계한다.

---

## 8. 정기 점검

| 주기 | 항목 |
|---|---|
| 매일 (축제 시즌) | 대시보드 확인, 정합성 검사 결과, **전화번호 파기 잡 실행 여부** (§2.2-6 이 0행), 멈춘 탈퇴 작업 0건 |
| 매주 | 오류 로그 리뷰, 느린 쿼리 확인 |
| 매월 | 의존성 취약점 스캔, 백업 무결성 확인, **Vercel·Supabase 사용량 확인** |
| 분기 | **복구 리허설**, 접근 권한 재검토, **관리자 점검** (`npm run admin:status` · 복구 코드 봉인본 확인 · 전량 회전 — §10.6) |
| 축제 전 | [09 §9](09-reliability.md) 리허설 체크리스트 전체 |
| **축제 2주 전** | **Supabase Pro 상향** ([08 §5](08-architecture.md)) — **이때부터 자동 백업이 생긴다.** 그 전에는 없다 |
| **축제 2주 전** | **Vercel·Supabase 결제 수단 유효성 확인** — 체크카드라 잔액 부족 시 결제가 그냥 실패한다. **실제로 겪었다**: Supabase `jong_fj` 조직의 2026-05-12 자 $11.29 가 넉 달간 미납으로 남아 "service disruption" 경고가 떠 있었다. Vercel 은 결제 실패 시 팀이 Hobby 로 내려가 **배포가 멈춘다** ([08 §5.1.2](08-architecture.md)) |
| **축제 2주 전** | **알리고 충전 잔액 확인·보충** (선불) |
| 축제 전날 | 실제 번호로 문자 수신 테스트 1회 |
| **축제 종료 후** | Supabase Free 하향 (다음 시즌까지) |

---

## 9. 미결정

| 항목 | 상태 |
|---|---|
| 오류 추적 도구 (Sentry 등) | [08](08-architecture.md) 스택 확정 후 |
| 로그 저장소 | 미정 |
| 알림 채널 (Slack / 카카오 / SMS) | 미정 — **코드는 2026.09.15 준비됨** (https 웹훅 adapter · §11.3). 실제 채널·담당자는 사용자 결정 O2 |
| 시간별 백업 구현 방식 | 미정 |
| 트랜잭션 메일 발송 | **결정 — Resend** (2026.09.10). 비밀번호 재설정(A3)용. ⚠️ **운영 전 도메인 인증(SPF/DKIM) 필요** — 스팸함으로 가면 유일한 복구 경로가 막힌다 |

---

## 10. 관리자 운영 런북 (2026.09.15)

> 관리자는 **DB 계정 1명**이다 (`super_admin` · `/admin` · 비밀번호 + TOTP · 세션 8시간 · 복구 코드 10개 1회용).
> 부스 계정과 완전히 분리돼 있고, 계좌 수정 · 대리 로그인 · 부스 CSV 권한은 **없다**.
> 코드: `lib/admin/*` · `scripts/admin-bootstrap.ts` · `scripts/admin-status.ts` · 테스트 `tests/admin-database.test.ts` · `tests/admin-ops-scripts.test.ts`

### 10.0 원칙

| 원칙 | 이유 |
|---|---|
| 복구 코드·TOTP 비밀키를 **화면 공유 · 채팅 · git · 클라우드 메모 · 사진**에 두지 않는다 | 이 둘이 있으면 비밀번호만으로 관리자가 된다 |
| 운영 DB 에 대한 쓰기(`admin:bootstrap` · 아래 비상 SQL)는 **대상 DB 를 `npm run admin:status` 로 먼저 확인**한다 | 개발 DB 와 운영 DB 를 헷갈리는 사고가 가장 흔하다 |
| 장애 중에는 **읽기 먼저**. 기존 세션이 살아 있으면 폐기하지 않는다 | 유일한 접근 경로를 스스로 끊지 않기 위해 |
| `ADMIN_SESSION_SECRET` 은 바꾸지 않는다 (바꾸면 모든 관리자 세션 **과 복구 코드**가 무효) | 교체가 필요하면 10.4 절차 안에서만 |

### 10.1 초기 등록 (한 번만)

1. 대상 DB 에 `0010_superadmin.sql` 까지 적용됐는지 확인 — `npm run admin:status` 가 `관리자: 0명` 을 출력해야 한다.
2. 비밀번호 해시를 만든다. 비밀번호가 셸 기록에 남지 않게 `read -s` 로 받는다.
   ```bash
   read -s ADMIN_PW; export ADMIN_PW
   npx tsx -e 'import("./lib/auth/password.ts").then(async (m) => console.log(await (m.hashPassword ?? m.default.hashPassword)(process.env.ADMIN_PW)))'
   unset ADMIN_PW
   ```
3. TOTP 비밀키(Base32 32자)를 만들어 인증 앱에 **직접 입력**으로 등록한다 (QR 사진을 남기지 않는다).
   ```bash
   node -e 'const b=require("crypto").randomBytes(20),a="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let s="",o="";for(const x of b)s+=x.toString(2).padStart(8,"0");for(let i=0;i+5<=s.length;i+=5)o+=a[parseInt(s.slice(i,i+5),2)];console.log(o)'
   ```
4. `ADMIN_EMAIL` · `ADMIN_PASSWORD_HASH` · `ADMIN_TOTP_SECRET` · `DIRECT_URL` · `ENCRYPTION_KEY` · `ADMIN_SESSION_SECRET` 을 환경에 넣고 **존재하지 않는 새 파일 경로**를 준다.
   ```bash
   npm run admin:bootstrap -- ./admin-recovery-codes.txt
   ```
   - 관리자가 이미 있으면 **아무것도 바꾸지 않고 거부**한다. 출력 파일이 이미 있어도 거부한다.
   - 성공하면 복구 코드 10개가 **권한 0600 파일**에만 쓰이고 화면에는 나오지 않는다. 감사 로그 `admin.bootstrapped` 1건.
5. 파일을 두 부 인쇄해 **봉인**하고(10.2), 원본 파일을 삭제한다. 환경에서 세 `ADMIN_*` 값과 TOTP 비밀키 메모를 지운다.
6. `/admin/login` 에서 비밀번호 + TOTP 로 로그인해 본다. `npm run admin:status` 가 `이상 없음` 이어야 한다.

### 10.2 복구 코드 보관 · 회전

| 항목 | 기준 (결정 O5 기본안 · 책임자 이름은 사용자가 정한다) |
|---|---|
| 보관 | 봉인 인쇄본 2부를 **서로 다른 물리 장소 2곳** (1차 책임자 · 2차 장소) |
| 허용 매체 | 봉인 인쇄본 또는 오프라인 암호화 매체. 클라우드 · 사진 · 메신저 금지 |
| 전량 회전 시점 | ① 코드를 1개라도 **사용**했을 때 ② 보관처가 **노출**됐을 수 있을 때 ③ `admin:status` 가 미사용 5개 미만을 경고할 때 ④ 분기 정기 점검 |
| 회전 방법 | `/admin/security` → 비밀번호 + **새** TOTP 코드 → 10개 재발급. 기존 코드는 전부 즉시 폐기된다. 화면을 떠나면 다시 볼 수 없다 |
| 회전 후 | 옛 인쇄본 2부를 회수해 파쇄. 새 인쇄본 봉인 |

### 10.3 TOTP 기기 분실

1. 봉인한 복구 코드 1개로 `/admin/login` 복구 로그인. **이 순간 기존 관리자 세션이 전부 폐기된다** (분실 기기의 세션 포함).
2. `/admin/security` 에서 복구 코드 전량 회전 → **TOTP 코드가 필요하다.** 분실 상태에서는 회전할 수 없다.
3. ⚠️ **현재 TOTP 재등록 화면이 없다.** 새 기기로 옮기려면 10.5 의 소유자 SQL 로 `totp_secret_enc` 를 새 비밀키 암호문으로 바꾼 뒤 로그인하고, 이어서 복구 코드를 회전한다.
   — 재인증 · 감사가 붙은 TOTP 재등록 명령은 **별도 작업 후보**다 (운영 검증 폴더 곁가지).

### 10.4 탈취 의심 (비밀번호 · 세션 · 복구 코드 노출)

| 순서 | 조치 | 방법 |
|---|---|---|
| 1 | **즉시 차단** | 소유자 연결로 `UPDATE super_admin SET disabled_at = now();` — 모든 관리자 로그인·세션이 바로 거부된다 (`resolveAdminSession` · `require_live_admin` 이 `disabled_at` 을 본다) |
| 2 | 확인 | `npm run admin:status` 가 `활성 관리자가 없습니다` 를 출력하는지 |
| 3 | 흔적 확인 | 소유자 연결로 `audit_log` 에서 `admin.login%` · `admin.sessions_revoked` · `superadmin.read` · `admin.contact_revealed` 를 시간순으로 본다. IP·시각만 보고 원문 값은 없다 |
| 4 | 자격 증명 교체 | 새 비밀번호 해시(10.1-2)·새 TOTP(10.1-3)를 만들어 `UPDATE super_admin SET password_hash=…, totp_secret_enc=…, last_totp_step=-1, disabled_at=NULL;` — `totp_secret_enc` 는 앱의 `ENCRYPTION_KEY` 로 암호화한 값이어야 한다 (`lib/crypto.ts` `encrypt`) |
| 5 | 세션 · 코드 무효화 | `UPDATE admin_session SET revoked_at = now() WHERE revoked_at IS NULL;` → 로그인 → `/admin/security` 복구 코드 전량 회전 |
| 6 | 기록 | 사고 기록에 시각·범위·조치를 남긴다. 부스 연락처 열람(`admin.contact_revealed`)이 있었다면 개인정보 사고 절차([11](11-legal-privacy.md))로 넘긴다 |

> 4 의 암호화 값 만들기와 SQL 은 **운영 DB 쓰기**다. 사용자 확인 없이 AI 가 실행하지 않는다.

### 10.5 퇴직 · 권한 이전

관리자는 1명이므로 "권한 이전" 은 **자격 증명 전부 교체**와 같다 — 10.4 의 4~5 를 수행하고 새 담당자가 10.2 보관을 다시 한다. 이메일을 바꿔야 하면 같은 UPDATE 에 `email` 을 넣는다(소문자). 두 번째 관리자 계정은 만들지 않는다 (`admin:status` 가 경고한다).

### 10.6 점검

| 주기 | 할 일 |
|---|---|
| 배포 전 · 분기 | `npm run admin:status` — 관리자 1명 · 활성 1 · 미사용 코드 5개 이상 · 모르는 살아 있는 세션 없음 |
| 분기 | 봉인 인쇄본 2곳 실물 확인 · 복구 코드 전량 회전 |
| 사고 후 | 10.4 전 과정 |

### 10.7 알려진 빈틈

| 빈틈 | 영향 | 처리 |
|---|---|---|
| TOTP 재등록 · 비밀번호 변경 화면 없음 | 교체가 소유자 SQL 로만 가능 | 재인증 + 감사 전용 명령으로 별도 작업 |
| 관리자 로그인 제한이 IP 단위(15분 5회) | 공격자가 IP 를 바꾸면 계정 단위 제한은 없다 | 비밀번호 + TOTP 가 모두 필요해 위험은 낮음. `admin.login_failed` 급증 경보는 **아직 없다** — 감사 로그 화면(/admin/audit)으로 본다. 경보 규칙 추가는 별도 작업 후보 |

---

## 11. 보존 기한 파기 · 잡 감시 · 경보 (2026.09.15)

> 목적: **"cron 이 안 돈다" 와 "기한 지난 개인정보가 남아 있다" 를 사람보다 먼저 안다.**
> 코드: `lib/retention/*` · `lib/ops/*` · `app/api/cron/{process-retention,monitor-jobs}` · `app/api/health/jobs` · `drizzle/0014_ops_retention.sql` · 테스트 `tests/ops-retention.test.ts`

### 11.1 잡과 주기 (정본 `lib/ops/jobs.ts` = `vercel.json`)

| 잡 | 주기 (UTC) | 하는 일 | 경보 기준 (마지막 성공 경과) |
|---|---|---|---|
| `purge-phones` | 매일 04:00 | 전화번호 마감/주문 +7일 파기 | 26시간 high · 50시간 critical |
| `process-retention` | 매일 04:30 | 아래 11.2 파기 | 26시간 high · 50시간 critical |
| `integrity` | 매시 정각 | 정합성 7종 — **위반 즉시 경보** (격리 critical · 그 밖 high) | 2시간 high · 6시간 critical |
| `process-withdrawals` | 매시 15분 | 탈퇴 기한 처리 | 2시간 high |
| `process-notifications` | 매분 | 문자 outbox | 10분 high · 60분 critical |
| `monitor-jobs` | 10분마다 | 감시 — 자기 자신은 **외부 heartbeat** 가 본다 | — |

모든 잡은 실행마다 `ops_job_run` 에 시작·끝·처리 건수·오류 코드(원문 메시지 아님)를 남긴다.
감시는 추가로 **연속 3회 실패 · 30분 넘게 running · 실패한 탈퇴 · 30분 넘은 문자 outbox · 24시간 넘은 미처리 웹훅 · 통지 대기/Storage 로 막힌 보존 파기**를 경보한다.
막 배포해 한 번도 안 돈 잡은 감시가 기준 시간 이상 돈 뒤부터 경보한다.

### 11.2 보존 기한 (정본 `lib/retention/policy.ts` · 결정 O3 — [11 §4](11-legal-privacy.md) 기한을 **상한**으로)

| 데이터 | 기한 | 방식 |
|---|---|---|
| 로그인 세션 · 재설정 · 이메일 인증 · 팀 초대 | 만료·폐기·사용 +30일 | batch 1000 DELETE |
| 관리자 세션 | 만료·폐기 +30일 | 전용 함수 `purge_expired_admin_sessions` |
| 끝난 문자 outbox (sent·failed·skipped) | +90일 | 전용 함수 · **pending·processing 은 남긴다** |
| 결제 웹훅 원문 | 처리 완료 +90일 | **미처리는 기한이 지나도 지우지 않고** 경보 |
| 탈퇴 작업 원장 (completed·cancelled) | +1년 | batch DELETE |
| 법정 결제 기록 `legal_billing_record` | 행별 `retention_until` | batch DELETE |
| 감사 로그 | +1년 | 전용 함수 `purge_expired_audit_log` (불변 트리거는 이 함수 안에서만 우회) |
| 운영 원장 `ops_job_run` · `ops_alert` | +30일 | batch DELETE |
| **부스 운영 데이터** (주문·항목·영업일·계좌) | 구독 만료 +60일 **통지** → 통지 뒤 30일 이상 · 만료 +90일 **파기** | `booth_retention` 상태기. **`RETENTION_BOOTH_PURGE_ENABLED=true` 일 때만 지운다** |

- 전용 함수는 `app.actor_type='system'` 이 아니면 거부하고, 기한을 함수 안에 고정하고, 한 번에 최대 5000행이다. 대상 ID 를 받지 않는다.
- 데이터군 하나가 실패해도 앞에서 지운 것은 되돌리지 않는다. 원장은 `failed` + 처리 건수 유지 + high 경보(`RETENTION_GROUP_FAILED`). 다음 날 같은 조건으로 다시 돈다.
- **부스 운영 데이터 파기는 기본으로 꺼져 있다.** 이유: ① 만료 60일 통지 메일 경로가 아직 없다 ② 법률 검토 전이다 ③ QR·메뉴 사진 Storage 삭제가 없다(사진이 있으면 `blocked_storage` 로 멈추고 경보). 꺼져 있어도 만료 표시와 `RETENTION_NOTICE_PENDING`(보통) 경보는 돈다.
- 집계값 분리 보존(11 §4.1 "집계값만 보존")용 테이블은 아직 없다 — 파기하면 그 부스의 매출 집계도 사라진다. 켜기 전에 결정한다.

### 11.3 경보 전달 (결정 O2 — 채널·담당자는 사용자가 정한다)

| 심각도 | 제안 채널 (10 §2.3) | 지금 코드 | 같은 경보 재전송 억제 |
|---|---|---|---|
| critical | 푸시 + SMS | `OPS_ALERT_WEBHOOK_URL` (https) 로 JSON POST · 없으면 로그 + `NO_CHANNEL` | 15분 |
| high | 푸시 | 같음 | 60분 |
| normal | 이메일 | 같음 | 24시간 |

- 경보 내용은 **심각도·코드·잡·건수·시각·실행 ID 만**이다. 테스트가 개인정보·원문이 섞이지 않는지 본다.
- SMS 경보는 **구현하지 않았다** — 실제 발송·과금이 생긴다. 필요하면 웹훅 수신 서비스(예: 메신저 봇)의 푸시로 받는다.
- 전달이 실패해도 원래 잡 결과는 바뀌지 않는다. `ops_alert.delivery_error` 에 코드가 남는다.

### 11.4 외부 heartbeat — "cron 전체가 멈춤" 잡기

1. `OPS_HEARTBEAT_SECRET` (16자 이상, `CRON_SECRET` 과 다르게) 을 Vercel Production 에 넣는다.
2. 외부 업타임 감시 서비스에 `GET https://<도메인>/api/health/jobs` · 헤더 `Authorization: Bearer <OPS_HEARTBEAT_SECRET>` · 5~10분 간격 · **200 이 아니면 알림**을 등록한다.
3. 200 조건: `monitor-jobs` 가 30분 안에 성공 · 최근 30분 critical 경보 0. 응답은 숫자 두 개(`monitorAgeMinutes` · `criticalAlerts`)뿐이다.

> 1·2 는 **사용자가 한다** (외부 서비스 가입·비밀값 입력). 하기 전까지 cron 전체 무실행은 감지되지 않는다.

### 11.5 경보를 받았을 때

| 코드 | 먼저 할 일 |
|---|---|
| `ISOLATION_VIOLATION_4` · `_5` (critical) | **모든 배포·파기 중단** → §5.4 |
| `INTEGRITY_VIOLATION_6` | `purge-phones` 수동 재실행 (Vercel Cron 화면에서 Run) → 다음 정각 integrity 가 0인지 |
| `JOB_STALE` · `JOB_NEVER_SUCCEEDED` | Vercel → Cron Jobs 에서 마지막 실행·로그 확인 · `CRON_SECRET` 설정 확인 · 수동 Run |
| `JOB_CONSECUTIVE_FAILURES` · `JOB_FAILED` · `RETENTION_GROUP_FAILED` | Vercel 함수 로그에서 `job` 필드로 찾기 (오류 클래스만 남는다) → DB 상태(§5.0) 확인 |
| `JOB_STUCK` | Supabase 잠금·긴 트랜잭션 확인 (`pg_stat_activity`) |
| `WITHDRAWAL_FAILED` | §5.7 · `last_error_code = LAST_OWNER` 면 부스의 owner 구성 확인 (마지막 owner 는 부스 전체 탈퇴로 안내) |
| `NOTIFICATION_BACKLOG` | §5.0.2 |
| `WEBHOOK_UNPROCESSED` | §5.5 — 원문은 지우지 않는다 |
| `RETENTION_NOTICE_PENDING` · `RETENTION_BLOCKED_STORAGE` | 통지 발송·Storage 삭제가 구현되기 전에는 **파기를 켜지 않는다** · 목록은 `booth_retention` (관리자 세션으로만 조회) |


---

## 12. 결제(그로블) 런북 (2026.09.16 · `0016`)

> **첫 원칙: 돈의 상태를 우리가 바꾸지 않는다.** 이용권을 손으로 열기 전에 **그로블 판매 관리에서 실제 거래를 먼저 확인**한다.
> 부스벨 화면의 상태는 그로블 웹훅을 받아 만든 결과이지, 돈 그 자체가 아니다.

### 12.1 구조 한 줄

```
/plans 결제 시작 → billing_checkout(참조값 해시) → 그로블 결제창
   → payment.completed 웹훅 → 서명 검증 → 정제 저장(webhook_event)
   → 처리기: 금액·통화·만료 대조 → subscription 활성 + billing_transaction + 메일 예약
```

정상 경로는 수신 라우트가 응답 뒤에 바로 처리하고, 실패·누락은 `/api/cron/process-webhooks`(5분)가 다시 집는다.
메일은 `/api/cron/process-mails`(10분).

### 12.2 무엇을 볼 것인가

| 어디 | 무엇 |
|---|---|
| 슈퍼어드민 부스 목록 | 상단 "결제 확인이 필요합니다" 카드 — 불일치·확인 중·처리 대기 웹훅·메일 실패·마지막 웹훅 24시간 경과 |
| 슈퍼어드민 부스 상세 | 그 부스의 결제 시도·거래 원장·메일 대기열 |
| `/api/cron/integrity` | 8~11번 검사 (아래) |

| 검사 | 뜻 |
|---|---|
| 8 결제 완료인데 이용권 없음 | 처리기가 멈췄거나 커밋이 깨졌다 |
| 9 환불됐는데 이용권 살아 있음 | 환불 처리가 중간에 끊겼다 |
| 10 30분 넘게 확인 중 | 웹훅이 오지 않았다 (엔드포인트·시크릿 확인) |
| 11 6시간 넘게 처리 안 된 웹훅 | 처리기 오류 — `webhook_event.error_code` 를 본다 |

### 12.3 자주 나오는 상황

| 증상 | 먼저 확인 | 조치 |
|---|---|---|
| 결제했는데 이용권이 안 켜짐 | `webhook_event` 에 그 이벤트가 있는가 | 없으면 그로블 웹훅 설정·시크릿. 있으면 `error_code` 확인 후 cron 이 재시도하게 둔다 |
| `error_code = UNKNOWN_REFERENCE` | 참조값이 우리 결제 시도와 맞지 않는다 | 결제 시작보다 웹훅이 먼저 온 경우는 자동 해결. 계속되면 그로블 거래의 `sellerReference` 를 확인 |
| `status = conflict` | 금액·통화·만료·이중 결제 | **이용권을 열지 않는다.** 그로블 거래 금액과 `expected_amount` 를 대조하고, 결정 뒤 관리자 이용권 조정으로 처리 |
| 취소 요청만 왔다 | `refund_requested_at` 만 설정됨 | 이용권은 유지한다. 환불 확정(`payment.refunded`) 전에는 끊지 않는다 |
| 메일이 안 갔다 | `email_outbox.status`·`last_error_code` | 결제·이용권과 무관하다. 키·도메인 인증을 고치면 재시도로 나간다 |
| 마지막 웹훅이 24시간 넘게 없다 | 그로블이 엔드포인트를 껐을 수 있다 (연속 실패 20건 + 3일) | 판매 관리에서 웹훅 상태 확인 → 다시 켜고 테스트 발송 |

### 12.4 웹훅 엔드포인트 점검

```bash
curl -i -X POST https://<운영주소>/api/webhooks/groble   # 3xx 가 없어야 한다 (있으면 재시도 없이 최종 실패)
```

- 서명이 없으므로 **401** 이 정상이다. 3xx·404 가 나오면 즉시 고친다.
- 시크릿이 비어 있으면 **503** 이다 (열어두지 않는다).

### 12.5 시크릿 회전

1. 그로블에서 재발급 → 새 값을 `GROBLE_WEBHOOK_SECRET` 에, **기존 값을 `GROBLE_WEBHOOK_SECRET_PREVIOUS`** 로 옮긴다
2. 24시간 뒤 `..._PREVIOUS` 를 비운다
3. 회전 중에는 두 서명 헤더 조합을 모두 받는다 (`lib/billing/groble-signature.ts`)

### 12.6 하지 않는 것

- 웹훅 원문(payload)을 저장하지 않는다. 남는 것은 정제된 최소 정보와 본문 해시·길이뿐이다
- `billing_transaction` 을 고치거나 지우지 않는다 (앱 역할에 권한 자체가 없다). 보정은 새 기록으로 한다
- return URL 의 파라미터로 성공을 판단하지 않는다
- 이용권을 손으로 열 때도 그로블 거래 확인 없이는 하지 않는다 — 감사 로그에 사유를 남긴다
