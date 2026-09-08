/**
 * 행위자 컨텍스트.
 * docs/04-tenancy-security.md 의 행위자 6종을 타입으로 고정한다.
 */
export type ActorContext =
  | { type: "account"; boothId: string; accountId: string; role: "owner" | "staff" }
  | { type: "kiosk"; boothId: string; kioskId: string; mode: "order" | "display" }
  | { type: "superadmin"; superadminId: string; reason: string }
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
