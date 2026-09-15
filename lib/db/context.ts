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

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "접근 권한이 없습니다.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class ConflictError extends Error {
  readonly status = 409;
  constructor(message = "다른 기기에서 이미 처리했습니다.") {
    super(message);
    this.name = "ConflictError";
  }
}

/**
 * 운영자·손님에게 그대로 보여줄 업무 규칙 위반 (400).
 * Server Action 의 actionError() 가 이 문구를 통과시킨다. 내부 실패(쿼리 오류 등)에는 쓰지 않는다.
 * ★ 이 파일은 import 가 없다. 클라이언트 컴포넌트가 가져오는 lib/order-status.ts 도 이걸 쓴다.
 */
export class DomainError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}
