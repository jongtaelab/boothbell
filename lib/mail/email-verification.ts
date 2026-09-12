import { EMAIL_VERIFY_MINUTES, type PendingVerificationMail } from "@/lib/auth";
import { appUrl } from "./password-reset";
import { sendMail, type Mail, type SendResult } from "./send";

export function verificationLink(token: string): string {
  return `${appUrl()}/verify#t=${encodeURIComponent(token)}`;
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function emailVerificationMail(to: string, link: string): Mail {
  return {
    to,
    subject: "[부스벨] 이메일 주소 확인",
    text: `부스벨 이메일 주소를 확인해 주세요.\n\n${link}\n\n링크는 ${EMAIL_VERIFY_MINUTES}분 동안 한 번만 사용할 수 있습니다.`,
    html: `<!doctype html><html lang="ko"><body style="font-family:-apple-system,'Apple SD Gothic Neo',sans-serif;color:#1a1a1a;line-height:1.6;max-width:480px;margin:0 auto;padding:24px"><p style="font-size:18px;font-weight:700">이메일 주소 확인</p><p>아래 버튼을 눌러 부스벨 계정의 이메일을 확인해 주세요.</p><p style="margin:24px 0"><a href="${escape(link)}" style="display:inline-block;background:#1B4332;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700">이메일 확인하기</a></p><p style="font-size:13px;color:#666">링크는 ${EMAIL_VERIFY_MINUTES}분 동안 한 번만 사용할 수 있습니다.</p></body></html>`,
  };
}

export async function sendEmailVerificationMail(pending: NonNullable<PendingVerificationMail>): Promise<SendResult> {
  return sendMail(emailVerificationMail(pending.to, verificationLink(pending.token)));
}
