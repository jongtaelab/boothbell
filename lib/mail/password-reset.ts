/**
 * 비밀번호 재설정 메일.
 *
 * ★ 토큰은 `?` 가 아니라 `#` 뒤에 둔다 — /reset#t=<토큰>
 *   `#` 뒤는 브라우저가 서버로 보내지 않는다. 요청 로그에도 Referer 에도 안 남는다.
 * ★ 메일에는 링크 하나뿐. 이미지·추적 픽셀·외부 리소스를 넣지 않는다.
 */
import { RESET_MINUTES, type PendingResetMail } from "@/lib/auth";
import { sendMail, type Mail, type SendResult } from "./send";

/**
 * 재설정 링크가 가리킬 주소.
 *
 *   1. NEXT_PUBLIC_APP_URL 이 있으면 그것 (로컬 · 도메인 연결 후 운영)
 *   2. 없으면 Vercel 이 배포마다 넣어주는 시스템 환경변수
 *        Production → VERCEL_PROJECT_PRODUCTION_URL (운영 주소)
 *        Preview    → VERCEL_BRANCH_URL             (develop 브랜치 주소 — 배포마다 안 바뀐다)
 *
 * ★ 요청의 Host 헤더로 만들지 않는다. 공격자가 Host 를 자기 사이트로 바꿔 재설정을 요청하면
 *   피해자에게 **공격자 사이트로 가는 진짜 토큰**이 메일로 간다 (Host header poisoning).
 *   환경변수는 요청이 바꿀 수 없다.
 * (2026.09.10 — Vercel 에 NEXT_PUBLIC_APP_URL 이 없어서 배포에선 링크를 못 만들던 것)
 */
export function appUrl(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.NEXT_PUBLIC_APP_URL?.trim();
  const vercelHost = env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_BRANCH_URL;
  const url = (explicit || (vercelHost ? `https://${vercelHost}` : "")).replace(/\/+$/, "");
  if (!/^https?:\/\/[^/?#]+$/.test(url)) {
    throw new Error("재설정 링크의 주소를 정할 수 없습니다. NEXT_PUBLIC_APP_URL 을 넣거나 Vercel 시스템 환경변수를 켜 주세요.");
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
