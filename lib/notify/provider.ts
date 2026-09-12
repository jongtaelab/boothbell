export type SmsMessage = { receiver: string; message: string };
export type SmsResult = { ok: true; messageId: string } | { ok: false; code: string; retryable: boolean };

export interface SmsProvider {
  send(message: SmsMessage): Promise<SmsResult>;
}
