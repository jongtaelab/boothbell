/**
 * 행위자 컨텍스트.
 * docs/04-tenancy-security.md 의 행위자 6종을 타입으로 고정한다.
 */
export type ActorContext =
  | { type: "account"; boothId: string; accountId: string; role: "owner" | "staff" }
  | { type: "kiosk"; boothId: string; kioskId: string; mode: "order" | "display" }
  // sessionTokenHash: 쿠키 원문 토큰의 HMAC 해시. 정책이 살아 있는 세션인지 DB 에서 확인한다 (0011 · W9-1)
  | { type: "superadmin"; superadminId: string; sessionTokenHash: string; reason: string }
  | { type: "system" };

export type BoothContext = Extract<ActorContext, { boothId: string }>;

/** owner 전용 동작 앞에 부른다. 실패하면 403. */
export function assertOwner(ctx: ActorContext): asserts ctx is Extract<ActorContext, { type: "account" }> {
  if (ctx.type !== "account" || ctx.role !== "owner") {
    throw new ForbiddenError("주인 권한이 필요합니다.");
  }
}

/** 주문을 만들 수 있는 것은 order 모드 키오스크뿐이다. */
export function assertOrderKiosk(ctx: ActorContext): asserts ctx is Extract<ActorContext, { type: "kiosk" }> {
  if (ctx.type !== "kiosk" || ctx.mode !== "order") {
    throw new ForbiddenError("주문 생성 권한이 없습니다.");
  }
}

/**
 * 오류 모델 — 사용자에게 보여줄 오류는 전부 DomainError 계열이다.
 *
 *   DomainError   업무 규칙 위반 · 사용자용 한글 문구 + 안정된 code + HTTP status (기본 400)
 *   ConflictError 다른 기기가 먼저 처리함 · 상태가 바뀜 (CONFLICT · 409)
 *   ForbiddenError 권한 없음 (FORBIDDEN · 403)
 *   PolicyError   lib/policy 의 권한 판단 (정책 code · 401/403) — DomainError 를 상속한다
 *
 * Server Action 의 actionError() 는 이 계열의 문구만 통과시키고, 그 밖의 오류(쿼리·드라이버·설정 오류)는
 * 대체 문구로 바꾼다. 그래서 **message 에는 화면에 그대로 떠도 되는 문구만** 넣는다 —
 * SQL·이메일·전화번호·설정값 이름을 넣지 않는다. 내부 불변식·설정 오류는 일반 Error 로 둔다.
 * ★ 이 파일은 import 가 없다. 클라이언트 컴포넌트가 가져오는 lib/order-status.ts 도 이걸 쓴다.
 */
export class DomainError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(message: string, options: { code?: string; status?: number } = {}) {
    super(message);
    this.name = "DomainError";
    this.code = options.code ?? "DOMAIN_RULE";
    this.status = options.status ?? 400;
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = "접근 권한이 없습니다.") {
    super(message, { code: "FORBIDDEN", status: 403 });
    this.name = "ForbiddenError";
  }
}

export class ConflictError extends DomainError {
  constructor(message = "다른 기기에서 이미 처리했습니다.") {
    super(message, { code: "CONFLICT", status: 409 });
    this.name = "ConflictError";
  }
}
