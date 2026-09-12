import type { SmsProvider, SmsResult } from "./provider";

const ENDPOINT = "https://apis.aligo.in/send/";

function required(name: "ALIGO_API_KEY" | "ALIGO_USER_ID" | "ALIGO_SENDER"): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

/** 알리고 공식 REST send API. 응답 메시지는 개인정보 혼입 가능성이 있어 반환·로그하지 않는다. */
export function aligoProvider(): SmsProvider {
  return {
    async send(input): Promise<SmsResult> {
      const body = new URLSearchParams({
        key: required("ALIGO_API_KEY"),
        user_id: required("ALIGO_USER_ID"),
        sender: required("ALIGO_SENDER"),
        receiver: input.receiver,
        msg: input.message,
        msg_type: "SMS",
      });
      if (process.env.ALIGO_TEST_MODE === "true") body.set("testmode_yn", "Y");
      let response: Response;
      try {
        response = await fetch(ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body,
          signal: AbortSignal.timeout(5_000),
        });
      } catch (error) {
        return { ok: false, code: error instanceof Error ? `NETWORK_${error.name}` : "NETWORK_ERROR", retryable: true };
      }
      const value = await response.json().catch(() => null) as { result_code?: number | string; msg_id?: number | string } | null;
      const code = Number(value?.result_code);
      const messageId = String(value?.msg_id ?? "");
      if (response.ok && code > 0 && /^\d{1,40}$/.test(messageId)) return { ok: true, messageId };
      return {
        ok: false,
        code: Number.isFinite(code) ? `ALIGO_${code}` : `HTTP_${response.status}`,
        retryable: response.status === 429 || response.status >= 500,
      };
    },
  };
}
