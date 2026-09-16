/**
 * 보존 기한 — 데이터군별 기준시각·기한·batch 의 단일 정본.
 *
 * 출처: claude/docs/product/11-legal-privacy.md §4 (결정 O3 기본안 — 법률 검토 전에는 문서 기한을 **상한**으로 쓰고
 * 삭제 범위를 넓히지 않는다). SQL 함수(drizzle/0014)에 고정된 기한과 같아야 한다 — tests/ops-retention.test.ts 가 대조한다.
 *
 * 전화번호(마감 +7일)는 기존 purge-phones 잡이 맡는다 → lib/db/repo/system.ts purgeExpiredPhones
 */
export const RETENTION = {
  /** 만료·폐기·사용한 로그인 세션 · 재설정 · 이메일 인증 · 팀 초대 */
  authTokensDays: 30,
  /** 만료·폐기한 관리자 세션 (보안 조사 최소 기간) */
  adminSessionsDays: 30,
  /** 끝난(사용·폐기·만료) 관리자 이메일 코드 대기 상태 (2026-09-16 · 0015) */
  adminChallengeDays: 7,
  /** 끝난(사용·폐기·만료) 가입 이메일 코드 대기 — 비밀번호 해시가 들어 있다 (2026-09-16 · 0017) */
  signupChallengeDays: 1,
  /** 끝난(sent·failed·skipped) 문자 outbox */
  notificationOutboxDays: 90,
  /** 처리 완료한 결제 웹훅 원문. 미처리는 기한이 지나도 지우지 않고 경보 */
  webhookEventDays: 90,
  /** 끝난(completed·cancelled) 탈퇴 작업 원장 */
  withdrawalLedgerDays: 365,
  /** 감사 로그 */
  auditLogDays: 365,
  /** 운영 원장(ops_job_run · ops_alert) */
  opsLedgerDays: 30,
  /** 구독 만료 뒤 통지(+60일)와 운영 데이터 파기(+90일). 통지 뒤 최소 30일은 기다린다 */
  boothNoticeDays: 60,
  boothPurgeDays: 90,
  boothNoticeLeadDays: 30,
} as const;

/** 한 번에 지우는 행 수와 데이터군당 최대 반복 — 긴 트랜잭션과 잠금을 피한다 */
export const RETENTION_BATCH = 1000;
export const RETENTION_MAX_BATCHES = 20;

/**
 * 부스 운영 데이터(주문·영업일·계좌) 파기는 기본으로 꺼져 있다.
 * 켜려면 RETENTION_BOOTH_PURGE_ENABLED=true — 파기 전 통지(이메일) 발송 경로와 법률 검토가 끝난 뒤에만.
 * 꺼져 있어도 만료 표시와 "통지 대기" 경보는 돈다.
 */
export function boothPurgeEnabled(): boolean {
  return process.env.RETENTION_BOOTH_PURGE_ENABLED === "true";
}
