import { decrypt } from "@/lib/crypto";
import { notifications } from "@/lib/db/repo";
import type { SmsProvider } from "./provider";
import { aligoProvider } from "./aligo";
import { smsDeliveryConfigured } from "./config";
import { notificationSystem } from "./system";

const safeLimit = () => Math.min(500, Math.max(1, Number(process.env.SMS_GLOBAL_DAILY_LIMIT) || 500));

export async function processNotifications(provider: SmsProvider = aligoProvider(), max = 20) {
  if (!smsDeliveryConfigured()) return { disabled: true as const, processed: 0, sent: 0, failed: 0, retried: 0, skipped: 0 };
  const tally = { disabled: false as const, processed: 0, sent: 0, failed: 0, retried: 0, skipped: 0 };
  for (let index = 0; index < Math.min(Math.max(max, 1), 50); index += 1) {
    const claim = await notificationSystem("claim", (tx) => notifications.claimNext(tx, safeLimit()));
    if (!claim) break;
    if ("skipped" in claim) { tally.skipped += 1; continue; }
    tally.processed += 1;
    let result: Awaited<ReturnType<SmsProvider["send"]>>;
    try {
      result = await provider.send({
        receiver: decrypt(claim.phoneEnc),
        message: `[${claim.boothName.slice(0, 12)}] ${claim.queueNumber}번 주문이 준비되었습니다. 부스에서 수령해 주세요.`,
      });
    } catch {
      // 공급자 구현이나 복호화가 예외를 던져도 한 건 때문에 큐 전체가 멈추지 않는다.
      // 예외 메시지는 개인정보를 포함할 수 있어 저장하지 않는다.
      result = { ok: false, code: "DELIVERY_EXCEPTION", retryable: true };
    }
    const state = await notificationSystem("finish", (tx) => notifications.finishAttempt(tx, claim, result));
    if (state === "sent") tally.sent += 1;
    else if (state === "retry") tally.retried += 1;
    else tally.failed += 1;
  }
  return tally;
}
