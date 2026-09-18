import type { Capability } from "./types";

/**
 * 공유 심사 부스 — 공모전 심사처럼 로그인 정보를 공개한 부스.
 *
 * 여러 사람이 같은 계정을 쓰므로 계정 탈취(팀 초대 → 소유자 승격 → 공유 계정 삭제)와
 * 다른 사용자 방해(다른 기기 로그아웃 · 부스 정보 덮어쓰기 · 탈퇴 · 영업 마감 · 메뉴 삭제)로 이어지는 동작만 막는다.
 * 메뉴 수정·품절, 주문 처리, 영업 시작, 기기, 리포트는 직접 눌러 보도록 그대로 둔다.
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
  // 되돌릴 수 없는 공용 상태 변화 — 한 사람이 누르면 다음 사람이 빈 부스를 본다
  "business-day.close", // 마감하면 결제 대기 주문이 자동 취소된다. 마감 화면·예상 시재는 그대로 볼 수 있다
  "menu.archive", // 삭제(보관)한 메뉴는 앱에서 되살릴 수 없다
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
