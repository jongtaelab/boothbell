import type { IntegrityViolation } from "@/lib/db/repo/system";
import type { OpsAlert } from "./alert";

/**
 * 정합성 위반 → 경보. 위반 이름(한글)은 싣지 않고 번호로 코드를 만든다.
 * 격리 위반(4·5번)은 critical — 모든 배포·파기를 멈추고 10-operations.md §5.4 로.
 */
export function integrityAlerts(violations: IntegrityViolation[], runId: string | null, occurredAt: string): OpsAlert[] {
  return violations.map((v) => ({
    severity: v.isolation ? "critical" : "high",
    code: v.isolation ? `ISOLATION_VIOLATION_${v.check}` : `INTEGRITY_VIOLATION_${v.check}`,
    job: "integrity",
    count: v.count,
    occurredAt,
    runId,
  }));
}
