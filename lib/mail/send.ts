/**
 * 메일 발송 — Resend.
 *
 * 비밀번호 재설정(A3) 전용이다. 손님 알림은 문자(알리고)다 — 메일이 아니다.
 *
 * SDK 없이 fetch 로 직접 부른다. 한 엔드포인트만 쓰는데 의존성을 늘릴 이유가 없다.
 *
 * ★ 키는 **발송 전용(Sending access)** 이다. 새어도 도메인·기록·다른 키에 못 닿는다.
 *   Full access 로 바꾸지 않는다. (조회 API 가 401 restricted_api_key 인 게 정상)
 * ★ 도메인 인증 전에는 Resend 가입 이메일로만 나간다. 운영 전 SPF/DKIM 필수 → docs/10 §9
 * ★ 실패 로그에 **받는 사람 주소를 남기지 않는다.** 상태 코드와 에러 이름만.
 * ★ 키는 호출할 때 읽는다 — 빌드가 시크릿을 요구하면 안 된다 (docs/08 §13.1.2)
 */
export type Mail = { to: string; subject: string; text: string; html: string };
export type SendResult = { ok: true; id: string } | { ok: false; status: number | null; reason: string };

const ENDPOINT = "https://api.resend.com/emails";

export async function sendMail(mail: Mail): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY 가 없습니다. .env.local · Vercel 환경변수를 확인하세요.");
  const from = process.env.MAIL_FROM || "onboarding@resend.dev";

  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `부스벨 <${from}>`, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    const reason = e instanceof Error ? e.name : "unknown";
    console.error("[mail] 발송 요청 실패", reason);
    return { ok: false, status: null, reason };
  }

  const body = (await res.json().catch(() => ({}))) as { id?: string; name?: string };
  if (!res.ok || !body.id) {
    const reason = body.name ?? "unknown";
    console.error("[mail] 발송 거부", res.status, reason);
    return { ok: false, status: res.status, reason };
  }
  return { ok: true, id: body.id };
}
