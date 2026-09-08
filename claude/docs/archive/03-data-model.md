# 03. 데이터 모델 · 권한

---

## 1. 계층 구조

```
축제 (Festival)
 └─ 부스 (Booth) ─────── 독립된 판매 채널
     ├─ 메뉴 (MenuItem)
     └─ 주문 (Order)
         └─ 주문항목 (OrderItem)
```

**부스 하나가 곧 독립 판매 채널이다.** 각 부스는 자기 계좌(QR), 자기 메뉴, 자기 주문 큐를 갖는다.

부스 간 통합 장바구니는 없다. 결제 주체가 부스마다 다르기 때문이며, 이는 제약이 아니라 구조의 전제다.

---

## 2. ERD

```
┌─────────────────┐
│    Festival     │
├─────────────────┤
│ id          PK  │
│ name            │
│ slug        UQ  │
│ start_date      │
│ end_date        │
│ status          │
│ created_at      │
└────────┬────────┘
         │ 1
         │
         │ N
┌────────▼────────┐         ┌──────────────────┐
│     Booth       │ 1     N │    MenuItem      │
├─────────────────┤─────────├──────────────────┤
│ id          PK  │         │ id           PK  │
│ festival_id FK  │         │ booth_id     FK  │
│ name            │         │ name             │
│ slug            │         │ price            │
│ manager_name    │         │ description      │
│ manager_phone   │         │ image_url        │
│ pin_hash        │         │ is_sold_out      │
│ qr_image_url    │         │ sort_order       │
│ bank_name       │         │ is_active        │
│ account_holder  │         │ created_at       │
│ invite_token UQ │         └──────────────────┘
│ status          │
│ created_at      │
└────────┬────────┘
         │ 1
         │
         │ N
┌────────▼────────┐         ┌──────────────────┐
│     Order       │ 1     N │    OrderItem     │
├─────────────────┤─────────├──────────────────┤
│ id          PK  │         │ id           PK  │
│ booth_id    FK  │         │ order_id     FK  │
│ queue_number    │         │ menu_item_id FK  │
│ total_amount    │         │ name_snapshot    │
│ status          │         │ price_snapshot   │
│ memo            │         │ quantity         │
│ created_at      │         │ subtotal         │
│ expires_at      │         └──────────────────┘
│ paid_at         │
│ completed_at    │
└─────────────────┘

┌─────────────────┐
│   AdminUser     │  운영자(슈퍼관리자) 전용 · 다른 테이블과 FK 없음
├─────────────────┤
│ id          PK  │
│ email       UQ  │
│ password_hash   │
│ created_at      │
└─────────────────┘
```

---

## 3. 테이블 상세

### 3.1 Festival

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | |
| name | text | 축제명 (예: 2026 가을 대동제) |
| slug | text UNIQUE | URL 식별자 |
| start_date | date | |
| end_date | date | |
| status | enum | `draft` / `active` / `ended` |
| created_at | timestamptz | |

### 3.2 Booth

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | |
| festival_id | uuid FK | |
| name | text | 부스명 (예: 컴공과 주점) |
| slug | text | 축제 내 고유. 공개 URL 경로에 사용 |
| manager_name | text | 부스 담당자명 |
| manager_phone | text | 연락처 |
| pin_hash | text | 부스 관리자 인증 PIN 해시 |
| qr_image_url | text | 담당자가 업로드한 토스 QR 이미지 |
| bank_name | text | QR 인식 실패 대비 표시용 |
| account_holder | text | 예금주명 (표시용) |
| invite_token | text UNIQUE | 초대 링크용 토큰. 사용 후 무효화 |
| status | enum | `pending` / `setup` / `active` / `closed` |
| created_at | timestamptz | |

> **계좌번호는 저장하지 않는다.** QR 이미지만으로 송금이 가능하며, 계좌번호를 DB에 두면 보호 의무만 늘어난다. `bank_name`과 `account_holder`는 QR 스캔 실패 시 손님이 수동으로 찾을 수 있게 하는 최소 정보다.

**status 의미**
- `pending` — 생성됨, 초대 미수락
- `setup` — 담당자 접속, 세팅 진행 중 (PIN 설정 또는 메뉴 등록 미완)
- `active` — 세팅 완료, 주문 접수 가능
- `closed` — 축제 종료 또는 운영 중단

### 3.3 MenuItem

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | |
| booth_id | uuid FK | |
| name | text | |
| price | integer | 원 단위 정수. **소수점 사용 안 함** |
| description | text | 선택 |
| image_url | text | 선택 |
| is_sold_out | boolean | 품절 토글 |
| sort_order | integer | 표시 순서 |
| is_active | boolean | 소프트 삭제용 |
| created_at | timestamptz | |

> 메뉴는 **하드 삭제하지 않는다.** 과거 주문이 참조하므로 `is_active = false`로 처리한다.

### 3.4 Order

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | |
| booth_id | uuid FK | |
| queue_number | integer | 부스별·일자별 순번 |
| total_amount | integer | 주문 시점 확정 금액 |
| status | enum | 04 문서 상태 머신 참조 |
| memo | text | 요청사항 (선택) |
| created_at | timestamptz | |
| expires_at | timestamptz | `created_at + 5분` |
| paid_at | timestamptz | 입금 확인 시각 |
| completed_at | timestamptz | 수령 완료 시각 |

**queue_number 발급 규칙**
- 부스별·일자별로 1부터 증가
- 동시 주문 충돌 방지를 위해 DB 시퀀스 또는 트랜잭션 내 `SELECT MAX + 1 FOR UPDATE` 사용
- 만료·취소된 번호는 재사용하지 않는다 (혼동 방지)

### 3.5 OrderItem

| 컬럼 | 타입 | 설명 |
|---|---|---|
| id | uuid PK | |
| order_id | uuid FK | |
| menu_item_id | uuid FK | 참조용 (nullable) |
| name_snapshot | text | 주문 시점 메뉴명 |
| price_snapshot | integer | 주문 시점 단가 |
| quantity | integer | |
| subtotal | integer | `price_snapshot × quantity` |

> **스냅샷 저장이 핵심이다.** 메뉴 가격이 축제 중 변경되어도 과거 주문 금액이 변하지 않아야 한다. 정산 분쟁을 막는 장치다.

### 3.6 AdminUser

운영자 계정. 다른 테이블과 FK 관계가 없으며, 권한은 애플리케이션·RLS 레벨에서 전역 부여한다.

---

## 4. 인덱스

```sql
-- 조회 빈도 순
CREATE INDEX idx_order_booth_status   ON "Order"(booth_id, status);
CREATE INDEX idx_order_booth_queue    ON "Order"(booth_id, queue_number);
CREATE INDEX idx_order_expires        ON "Order"(expires_at) WHERE status = 'PENDING';
CREATE INDEX idx_menuitem_booth_sort  ON "MenuItem"(booth_id, sort_order) WHERE is_active;
CREATE INDEX idx_orderitem_order      ON "OrderItem"(order_id);
CREATE INDEX idx_booth_festival       ON "Booth"(festival_id);
CREATE UNIQUE INDEX idx_booth_slug    ON "Booth"(festival_id, slug);
CREATE UNIQUE INDEX idx_booth_invite  ON "Booth"(invite_token);
```

`Order(booth_id, status)`가 가장 중요하다. 부스 관리자 화면의 주문 큐 조회에 매 초 단위로 사용된다.

`idx_order_expires`는 부분 인덱스다. `PENDING`이 아닌 주문은 만료 검사 대상이 아니므로 인덱스 크기를 줄인다.

---

## 5. 권한 모델

### 5.1 역할 정의

| 역할 | 인증 방식 | 접근 범위 |
|---|---|---|
| 손님 (Guest) | 없음 | 부스 공개 페이지 조회, 주문 생성, 자기 주문 상태 조회 |
| 부스 관리자 (Booth Manager) | 초대 링크 + PIN | 자기 부스만 (읽기·쓰기) |
| 슈퍼관리자 (Admin) | 이메일 + 비밀번호 | 전체 |

### 5.2 권한 매트릭스

| 리소스 · 동작 | 손님 | 부스 관리자 | 슈퍼관리자 |
|---|:---:|:---:|:---:|
| 부스 메뉴 조회 | ✅ | ✅ | ✅ |
| 주문 생성 | ✅ | ✅ | ✅ |
| 자기 주문 상태 조회 | ✅ | ✅ | ✅ |
| 부스 전체 주문 목록 조회 | ❌ | 자기 부스 | ✅ |
| 주문 상태 변경 | ❌ | 자기 부스 | ✅ |
| 메뉴 생성·수정·품절 | ❌ | 자기 부스 | ✅ |
| 부스 정보 수정 (QR·PIN) | ❌ | 자기 부스 | ✅ |
| 부스 매출 조회 | ❌ | 자기 부스 | ✅ |
| 축제 생성·수정 | ❌ | ❌ | ✅ |
| 부스 생성·삭제 | ❌ | ❌ | ✅ |
| 초대 링크 발급 | ❌ | ❌ | ✅ |
| 전체 부스 현황 조회 | ❌ | ❌ | ✅ |

### 5.3 인증 설계 의도

**부스 관리자는 회원가입을 요구하지 않는다.**

축제 3일 쓰고 버릴 계정에 이메일 가입·비밀번호 설정·이메일 인증을 요구하면 온보딩에서 이탈한다. 부스 30개 × 담당자 30명을 축제 전날 밤에 세팅해야 하는 현실을 고려한 결정이다.

```
운영자가 부스 생성
      │
      ▼
초대 링크 발급 (invite_token)
      │
      ▼
담당자가 링크 접속
      │
      ▼
PIN 4~6자리 설정  ← 이것이 유일한 인증 수단
      │
      ▼
invite_token 무효화
```

**PIN의 한계와 수용 이유**
- 4~6자리 PIN은 보안이 강하지 않다
- 그러나 보호 대상이 "3일짜리 축제 부스의 주문 목록"이며 금전이 시스템에 없다
- 무차별 대입 방어를 위해 **5회 실패 시 10분 잠금**을 적용한다
- 세션은 축제 종료일 자정에 만료

### 5.4 Supabase RLS 정책 (개요)

애플리케이션 코드에서 권한 체크를 빠뜨려도 데이터가 새지 않도록 DB 레벨에서 격리한다.

```sql
-- Booth 세션 컨텍스트는 JWT claim 또는 세션 변수로 주입
-- 예: current_setting('app.booth_id')

-- Order: 부스 관리자는 자기 부스만
CREATE POLICY order_booth_manager ON "Order"
  FOR ALL
  USING (booth_id = current_setting('app.booth_id')::uuid);

-- Order: 손님은 자기 주문 1건만 (주문 id를 아는 경우)
CREATE POLICY order_guest_select ON "Order"
  FOR SELECT
  USING (id = current_setting('app.order_id')::uuid);

-- MenuItem: 공개 조회는 활성 메뉴만
CREATE POLICY menuitem_public_select ON "MenuItem"
  FOR SELECT
  USING (is_active = true);

-- Admin: 전역 접근
CREATE POLICY admin_all ON "Order"
  FOR ALL
  USING (current_setting('app.role') = 'admin');
```

> 위는 정책 방향을 보여주는 개요다. 실제 구현 시 Supabase Auth의 커스텀 클레임 구조에 맞춰 재작성한다.

### 5.5 손님 주문 조회 보안

손님은 인증이 없으므로 주문 id(uuid)를 아는 것이 곧 조회 권한이 된다.

- **uuid v4 사용** — 순차 id를 쓰면 다른 손님 주문을 열람할 수 있다
- **노출 범위 제한** — 대기번호, 금액, 상태만 반환. 담당자 연락처 등은 제외
- **URL 수명** — 주문 완료 후 일정 시간 경과 시 접근 차단

---

## 6. 데이터 보존 및 파기

| 데이터 | 보존 | 파기 시점 |
|---|---|---|
| 주문·주문항목 | 축제 종료 후 정산 확인까지 | 정산 확인 후 집계값만 남기고 상세 파기 |
| 부스 담당자 연락처 | 축제 기간 | 축제 종료 후 |
| QR 이미지 | 축제 기간 | 축제 종료 후 |
| 입금자명 (Phase 2) | 매칭 시점 한정 | 매칭 완료 즉시 또는 당일 파기 |
| 매출 집계값 | 무기한 | — (개인정보 아님) |

---

## 7. 마이그레이션 순서

```
1. Festival
2. Booth          (Festival FK)
3. MenuItem       (Booth FK)
4. Order          (Booth FK)
5. OrderItem      (Order, MenuItem FK)
6. AdminUser      (독립)
7. 인덱스
8. RLS 정책
```
