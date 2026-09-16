/**
 * 가입 인증 코드 메일 (2026-09-16 · D-092).
 *
 * ★ 링크가 없다. 코드는 사람이 가입 화면에 직접 옮겨 적는다.
 *   눌러서 인증되는 링크를 넣으면 메일 보안 스캐너가 먼저 열어 1회용을 소진시키고,
 *   피싱 메일과 구분하기도 어려워진다 (lib/mail/admin-code.ts 와 같은 이유).
 * ★ 이미지·추적 픽셀·외부 리소스를 넣지 않는다.
 * ★ 코드는 제목에도 넣는다 — 폰 알림만 보고 옮겨 적을 수 있게. 코드 자체가 10분 1회용이다.
 */
import { SIGNUP_CODE_MINUTES, type PendingSignUpCodeMail } from "@/lib/auth";
import { sendMail, type Mail, type SendResult } from "./send";

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function signupCodeMail(to: string, code: string): Mail {
  const subject = `[부스벨] 가입 인증 코드 ${code}`;
  const text = [
    "부스벨 가입 화면에 아래 코드를 입력해 주세요.",
    "",
    code,
    "",
    `코드는 ${SIGNUP_CODE_MINUTES}분 동안 한 번만 쓸 수 있습니다.`,
    "가입을 요청하지 않았다면 이 메일을 무시해 주세요. 코드를 입력하지 않으면 계정이 만들어지지 않습니다.",
  ].join("\n");
  const html = `<!doctype html><html lang="ko"><body style="font-family:-apple-system,'Apple SD Gothic Neo',sans-serif;color:#1a1a1a;line-height:1.6;max-width:480px;margin:0 auto;padding:24px">
<p style="font-size:18px;font-weight:700;margin:0 0 16px">부스벨 가입 인증 코드</p>
<p>가입 화면에 아래 코드를 입력해 주세요.</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:24px 0;font-family:ui-monospace,Menlo,monospace">${escape(code)}</p>
<p style="font-size:13px;color:#666">코드는 ${SIGNUP_CODE_MINUTES}분 동안 한 번만 쓸 수 있습니다.<br>가입을 요청하지 않았다면 이 메일을 무시해 주세요. 코드를 입력하지 않으면 계정이 만들어지지 않습니다.</p>
</body></html>`;
  return { to, subject, text, html };
}

export async function sendSignupCodeMail(pending: PendingSignUpCodeMail): Promise<SendResult> {
  return sendMail(signupCodeMail(pending.to, pending.code));
}
