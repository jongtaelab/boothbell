/**
 * 관리자 메일 — 2단계 코드와 알림 (2026-09-16 · D-091).
 *
 * ★ 링크가 없다. 코드는 사람이 직접 옮겨 적는다.
 *   눌러서 로그인되는 링크를 넣으면 메일 보안 스캐너가 먼저 열어 1회용을 소진시키고,
 *   피싱 메일과 구분하기도 어려워진다.
 * ★ 이미지·추적 픽셀·외부 리소스를 넣지 않는다 (password-reset.ts 와 같은 규칙).
 * ★ 알림 메일은 "내가 한 게 아니면" 을 반드시 적는다 — 인증 앱과 달리 이메일 코드는
 *   누가 내 비밀번호로 시도하면 알아챌 수 있다는 것이 유일하게 나아지는 점이다.
 */
import { CODE_MINUTES } from "@/lib/admin/email-code";
import type { Mail } from "./send";

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const shell = (title: string, body: string) =>
  `<!doctype html><html lang="ko"><body style="font-family:-apple-system,'Apple SD Gothic Neo',sans-serif;color:#1a1a1a;line-height:1.6;max-width:480px;margin:0 auto;padding:24px">
<p style="font-size:18px;font-weight:700;margin:0 0 16px">${escape(title)}</p>
${body}
</body></html>`;

/** 요청한 곳을 알아볼 수 있을 만큼만. 주소 전체를 적지 않는다. */
export function roughOrigin(ip: string | null | undefined): string {
  if (!ip) return "알 수 없는 곳";
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.*`;
  const v6 = ip.split(":").filter(Boolean);
  return v6.length > 2 ? `${v6[0]}:${v6[1]}:*` : "알 수 없는 곳";
}

const PURPOSE_LABEL = {
  login: "관리자 로그인",
  rotate_recovery: "복구 코드 재발급",
  change_password: "관리자 비밀번호 변경",
} as const;

export function adminCodeMail(to: string, code: string, purpose: keyof typeof PURPOSE_LABEL, ip?: string | null): Mail {
  const what = PURPOSE_LABEL[purpose];
  const subject = `[부스벨] ${what} 인증 코드 ${code}`;
  const text = [
    `${what}을(를) 위한 인증 코드입니다.`,
    "",
    `    ${code}`,
    "",
    `코드는 ${CODE_MINUTES}분 동안 한 번만 쓸 수 있습니다.`,
    `요청한 곳: ${roughOrigin(ip)}`,
    "",
    "요청하지 않으셨다면 비밀번호가 새었을 수 있습니다.",
    "코드를 아무에게도 알려주지 마시고, 비밀번호를 바꿔 주세요.",
  ].join("\n");
  const html = shell(
    `${what} 인증 코드`,
    `<p style="font-size:32px;font-weight:700;letter-spacing:.2em;margin:24px 0;font-variant-numeric:tabular-nums">${escape(code)}</p>
<p style="font-size:13px;color:#666">코드는 ${CODE_MINUTES}분 동안 한 번만 쓸 수 있습니다.<br>요청한 곳: ${escape(roughOrigin(ip))}</p>
<p style="font-size:13px;color:#666">요청하지 않으셨다면 비밀번호가 새었을 수 있습니다. 코드를 아무에게도 알려주지 마시고, 비밀번호를 바꿔 주세요.</p>`,
  );
  return { to, subject, text, html };
}

/** 로그인이 실제로 성공했을 때. 실패해도 로그인을 막지 않는다 (알림일 뿐이다). */
export function adminLoginNoticeMail(to: string, at: Date, ip?: string | null, recovered = false): Mail {
  const when = at.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
  const how = recovered ? "복구 코드" : "이메일 인증 코드";
  const subject = "[부스벨] 관리자 로그인 알림";
  const text = [
    "관리자 계정에 로그인했습니다.",
    "",
    `시각: ${when} (한국 시간)`,
    `방법: ${how}`,
    `요청한 곳: ${roughOrigin(ip)}`,
    "",
    "본인이 아니라면 지금 바로 비밀번호를 바꾸고 관리자 세션을 모두 폐기하세요.",
  ].join("\n");
  const html = shell(
    "관리자 로그인 알림",
    `<p>관리자 계정에 로그인했습니다.</p>
<p style="font-size:14px">시각: ${escape(when)} (한국 시간)<br>방법: ${escape(how)}<br>요청한 곳: ${escape(roughOrigin(ip))}</p>
<p style="font-size:13px;color:#666">본인이 아니라면 지금 바로 비밀번호를 바꾸고 관리자 세션을 모두 폐기하세요.</p>`,
  );
  return { to, subject, text, html };
}

export function adminPasswordChangedMail(to: string, at: Date): Mail {
  const when = at.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
  const subject = "[부스벨] 관리자 비밀번호가 바뀌었습니다";
  const text = [
    "관리자 비밀번호가 바뀌었습니다.",
    "",
    `시각: ${when} (한국 시간)`,
    "",
    "본인이 아니라면 보관해 둔 복구 코드로 로그인해 비밀번호를 다시 바꾸세요.",
  ].join("\n");
  const html = shell(
    "관리자 비밀번호 변경",
    `<p>관리자 비밀번호가 바뀌었습니다.</p>
<p style="font-size:14px">시각: ${escape(when)} (한국 시간)</p>
<p style="font-size:13px;color:#666">본인이 아니라면 보관해 둔 복구 코드로 로그인해 비밀번호를 다시 바꾸세요.</p>`,
  );
  return { to, subject, text, html };
}
