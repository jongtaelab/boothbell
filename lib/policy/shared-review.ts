import type { Capability } from "./types";

/**
 * 공유 심사 부스 — 공모전 심사처럼 로그인 정보를 공개한 부스.
 *
 * 여러 사람이 같은 계정을 쓰므로 계정 탈취(팀 초대 → 소유자 승격 → 공유 계정 삭제)와
 * 다른 사용자 방해(다른 기기 로그아웃 · 부스 정보 덮어쓰기 · 탈퇴)로 이어지는 동작만 막는다.
 * 메뉴·주문·영업·기기·리포트는 직접 눌러 보도록 그대로 둔다.
 *
 * 대상은 환경변수 SHARED_REVIEW_BOOTH_IDS(쉼표 구분 부스 id)로 정한다. 비어 있으면 아무 부스도 해당하지 않는다.
 * 설계: claude/in-progress/2026-09-18_공모전_심사용_계정_안내창/02_설계.md §5
 */
export const SHARED_REVIEW_LOCKED: ReadonlySet<Capability> = new Set<Capability>([
  "team.manage",
  "session.revoke-own",
  "account.withdraw",
  "booth.settings.write",
  "booth.payment.write",
]);

export const SHARED_REVIEW_REASON = "심사용 공유 부스에서는 이 기능을 쓸 수 없습니다.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseSharedReviewBoothIds(raw: string | undefined): ReadonlySet<string> {
  return new Set((raw ?? "").split(",").map((id) => id.trim().toLowerCase()).filter((id) => UUID.test(id)));
}

export function isSharedReviewBooth(boothId: string | null | undefined): boolean {
  if (!boothId) return false;
  return parseSharedReviewBoothIds(process.env.SHARED_REVIEW_BOOTH_IDS).has(boothId.toLowerCase());
}
