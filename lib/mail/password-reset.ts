/**
 * 비밀번호 재설정 메일.
 *
 * ★ 토큰은 `?` 가 아니라 `#` 뒤에 둔다 — /reset#t=<토큰>
 *   `#` 뒤는 브라우저가 서버로 보내지 않는다. 요청 로그에도 Referer 에도 안 남는다.
 * ★ 메일에는 링크 하나뿐. 이미지·추적 픽셀·외부 리소스를 넣지 않는다.
 */
import { RESET_MINUTES, type PendingResetMail } from "@/lib/auth";
import { sendMail, type Mail, type SendResult } from "./send";

function appUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (!url || !/^https?:\/\//.test(url)) {
    throw new Error("NEXT_PUBLIC_APP_URL 이 없거나 형식이 올바르지 않습니다. 재설정 링크를 만들 수 없습니다.");
  }
  return url;
}

export function resetLink(token: string): string {
  return `${appUrl()}/reset#t=${encodeURIComponent(token)}`;
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function passwordResetMail(to: string, link: string): Mail {
  const subject = "[부스벨] 비밀번호 재설정 링크";
  const text = [
    "부스벨 비밀번호 재설정을 요청하셨습니다.",
    "",
    `아래 링크에서 새 비밀번호를 정해 주세요. 링크는 ${RESET_MINUTES}분 동안 한 번만 쓸 수 있습니다.`,
    "",
    link,
    "",
    "요청하지 않으셨다면 이 메일을 무시하세요. 비밀번호는 바뀌지 않습니다.",
  ].join("\n");
  const html = `<!doctype html><html lang="ko"><body style="font-family:-apple-system,'Apple SD Gothic Neo',sans-serif;color:#1a1a1a;line-height:1.6;max-width:480px;margin:0 auto;padding:24px">
<p style="font-size:18px;font-weight:700;margin:0 0 16px">비밀번호 재설정</p>
<p>부스벨 비밀번호 재설정을 요청하셨습니다.<br>아래 버튼을 눌러 새 비밀번호를 정해 주세요.</p>
<p style="margin:24px 0"><a href="${escape(link)}" style="display:inline-block;background:#1B4332;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700">새 비밀번호 정하기</a></p>
<p style="font-size:13px;color:#666">링크는 ${RESET_MINUTES}분 동안 한 번만 쓸 수 있습니다.<br>요청하지 않으셨다면 이 메일을 무시하세요. 비밀번호는 바뀌지 않습니다.</p>
</body></html>`;
  return { to, subject, text, html };
}

/** Server Action 이 after() 안에서 부른다 — 응답을 보낸 뒤라 가입 여부가 응답 시간으로 새지 않는다 */
export async function sendPasswordResetMail(pending: NonNullable<PendingResetMail>): Promise<SendResult> {
  return sendMail(passwordResetMail(pending.to, resetLink(pending.token)));
}
