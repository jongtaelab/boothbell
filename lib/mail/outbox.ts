import "server-only";

import { sql } from "drizzle-orm";
import { billingSystem } from "@/lib/billing/system";
import { festivalPlanByKey } from "@/lib/billing/plans";
import { sendMail, type Mail } from "./send";
import { refundCompletedMail, subscriptionActivatedMail } from "./billing";

/**
 * 거래성 메일 대기열 처리.
 *
 *  - 예약은 결제 처리와 같은 트랜잭션에서 한다 (lib/billing/service.ts). 여기서는 **보내기만** 한다
 *  - 실패해도 결제·이용권은 그대로다. 다음 시도 시각을 잡고 다시 시도한다
 *  - 받는 사람 주소·메일 본문을 로그에 남기지 않는다
 *  - 발송 키가 없으면 보내지 않고 그대로 둔다 (조용히 성공 처리하지 않는다)
 */
export type MailSummary = { claimed: number; sent: number; failed: number; skipped: number };

const MAX_ATTEMPTS = 6;

type OutboxRow = {
  id: string;
  account_id: string;
  template: string;
  payload: { plan?: string; amount?: number; periodStart?: string; periodEnd?: string; periodEndAt?: string } | null;
  attempts: number;
  email: string | null;
};

export async function processEmailOutbox(limit = 20): Promise<MailSummary> {
  const summary: MailSummary = { claimed: 0, sent: 0, failed: 0, skipped: 0 };
  if (!process.env.RESEND_API_KEY) return summary;

  for (let i = 0; i < limit; i += 1) {
    const row = await billingSystem("processEvent", async (tx) => {
      const rows = await tx.execute(sql`
        WITH candidate AS (
          SELECT id FROM email_outbox
          WHERE status = 'pending' AND next_attempt_at <= now()
          ORDER BY next_attempt_at LIMIT 1 FOR UPDATE SKIP LOCKED
        )
        UPDATE email_outbox o SET status = 'sending', attempts = o.attempts + 1, updated_at = now()
        FROM candidate WHERE o.id = candidate.id
        RETURNING o.id, o.account_id, o.template, o.payload, o.attempts,
                  (SELECT a.email FROM account a WHERE a.id = o.account_id) AS email
      `);
      return (rows as unknown as OutboxRow[])[0] ?? null;
    });
    if (!row) break;
    summary.claimed += 1;

    let mail: Mail | null = null;
    try {
      mail = buildMail(row);
    } catch {
      // 앱 주소(NEXT_PUBLIC_APP_URL·Vercel 시스템 변수)가 없으면 링크를 만들 수 없다.
      // 환경 문제라 다시 시도하면 되므로 잡을 죽이지 않고 이 건만 미뤄 둔다.
      await finish(row.id, "pending", "APP_URL_MISSING");
      summary.failed += 1;
      continue;
    }
    if (!mail) {
      // 받는 사람이 없거나(탈퇴) 모르는 템플릿이다. 다시 시도해도 같으므로 건너뛴다.
      await finish(row.id, "skipped", "NO_RECIPIENT");
      summary.skipped += 1;
      continue;
    }

    const result = await sendMail(mail);
    if (result.ok) {
      await finish(row.id, "sent", null, result.id);
      summary.sent += 1;
    } else {
      const giveUp = row.attempts >= MAX_ATTEMPTS;
      await finish(row.id, giveUp ? "failed" : "pending", safeCode(result.reason));
      summary.failed += 1;
    }
  }
  return summary;
}

function buildMail(row: OutboxRow) {
  if (!row.email) return null;
  const payload = row.payload ?? {};
  const planName = festivalPlanByKey(payload.plan ?? "")?.name ?? "부스벨 이용권";
  const amount = typeof payload.amount === "number" ? payload.amount : 0;
  if (row.template === "subscription-activated") {
    return subscriptionActivatedMail({
      to: row.email,
      planName,
      amount,
      periodStart: payload.periodStart ?? null,
      periodEnd: payload.periodEnd ?? null,
    });
  }
  if (row.template === "refund-completed") {
    return refundCompletedMail({ to: row.email, planName, amount });
  }
  return null;
}

async function finish(id: string, status: "sent" | "failed" | "skipped" | "pending", errorCode: string | null, providerMessageId?: string) {
  await billingSystem("processEvent", (tx) =>
    tx.execute(sql`
      UPDATE email_outbox SET
        status = ${status},
        last_error_code = ${errorCode},
        provider_message_id = COALESCE(${providerMessageId ?? null}, provider_message_id),
        next_attempt_at = CASE WHEN ${status} = 'pending'
          THEN now() + LEAST(interval '2 hours', interval '5 minutes' * power(3, LEAST(attempts, 4)))
          ELSE next_attempt_at END,
        updated_at = now()
      WHERE id = ${id}
    `),
  );
}

/** 원장에 넣어도 되는 코드로 줄인다. 원문 오류 메시지에는 주소가 섞일 수 있다. */
function safeCode(reason: string): string {
  const cleaned = reason.toUpperCase().replace(/[^A-Z0-9_]/g, "_").slice(0, 60);
  return /^[A-Z]/.test(cleaned) ? cleaned : "SEND_FAILED";
}
