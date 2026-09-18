/**
 * cron 잡 목록과 기대 주기 — 감시(monitor-jobs)의 단일 정본.
 * vercel.json 의 schedule 과 맞아야 한다 (tests/ops-retention.test.ts 가 대조한다).
 */
export const OPS_JOBS = {
  "purge-phones":          { path: "/api/cron/purge-phones",          schedule: "0 4 * * *",    staleHighMinutes: 26 * 60, staleCriticalMinutes: 50 * 60 },
  "integrity":             { path: "/api/cron/integrity",             schedule: "0 * * * *",    staleHighMinutes: 2 * 60,  staleCriticalMinutes: 6 * 60 },
  "process-withdrawals":   { path: "/api/cron/process-withdrawals",   schedule: "15 * * * *",   staleHighMinutes: 2 * 60,  staleCriticalMinutes: 26 * 60 },
  "process-notifications": { path: "/api/cron/process-notifications", schedule: "* * * * *",    staleHighMinutes: 10,      staleCriticalMinutes: 60 },
  "process-retention":     { path: "/api/cron/process-retention",     schedule: "30 4 * * *",   staleHighMinutes: 26 * 60, staleCriticalMinutes: 50 * 60 },
  "monitor-jobs":          { path: "/api/cron/monitor-jobs",          schedule: "*/10 * * * *", staleHighMinutes: 30,      staleCriticalMinutes: 60 },
  "process-webhooks":      { path: "/api/cron/process-webhooks",      schedule: "*/5 * * * *",  staleHighMinutes: 30,      staleCriticalMinutes: 3 * 60 },
  "process-mails":         { path: "/api/cron/process-mails",         schedule: "*/10 * * * *", staleHighMinutes: 40,      staleCriticalMinutes: 6 * 60 },
  // 공모전 심사 부스 하루 영업 (한국 11:30) — 심사 종료(2026-09-26) 뒤 제거한다. 06_자동_영업_계획.md
  "review-booth":          { path: "/api/cron/review-booth",          schedule: "30 2 * * *",   staleHighMinutes: 26 * 60, staleCriticalMinutes: 50 * 60 },
} as const;

export type OpsJobName = keyof typeof OPS_JOBS;

/** 이만큼 연속 실패하면 high 경보 */
export const CONSECUTIVE_FAILURES_HIGH = 3;
/** running 으로 이만큼 멈춰 있으면 실패로 본다 (Vercel 함수 최대 60초보다 넉넉히) */
export const STUCK_RUNNING_MINUTES = 30;
