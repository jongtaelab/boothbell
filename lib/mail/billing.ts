import { formatWon } from "@/lib/billing/plans";
import { appUrl } from "./password-reset";
import type { Mail } from "./send";

/**
 * 결제 관련 안내 메일 — 이용권 활성화 · 환불 완료.
 *
 * 규칙
 *  - 메일은 **알림일 뿐**이다. 상태의 정본은 앱의 내 이용권 화면이다 (메일이 실패해도 결제는 유효하다)
 *  - 금액·기간·플랜명만 담는다. 카드 정보·구매자 연락처는 애초에 우리에게 없다
 *  - 링크는 우리 도메인만. 그로블 주소를 메일에 넣지 않는다 (피싱과 구분이 안 된다)
 */
const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const DATE = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

const formatPeriod = (iso: string | null): string => {
  if (!iso) return "";
  const at = Date.parse(iso);
  return Number.isFinite(at) ? DATE.format(new Date(at)) : "";
};

const shell = (title: string, body: string, linkLabel: string, linkPath: string): string =>
  `<!doctype html><html lang="ko"><body style="font-family:-apple-system,'Apple SD Gothic Neo',sans-serif;color:#1a1a1a;line-height:1.6;max-width:480px;margin:0 auto;padding:24px">`
  + `<p style="font-size:18px;font-weight:700">${escape(title)}</p>${body}`
  + `<p style="margin:24px 0"><a href="${escape(appUrl() + linkPath)}" style="display:inline-block;background:#1B4332;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700">${escape(linkLabel)}</a></p>`
  + `<p style="font-size:13px;color:#666">부스벨 이용료는 손님 주문대금과 별개입니다. 손님 결제는 부스 계좌로 직접 들어갑니다.</p>`
  + `</body></html>`;

export type ActivatedMailInput = { to: string; planName: string; amount: number; periodStart: string | null; periodEnd: string | null };

export function subscriptionActivatedMail(input: ActivatedMailInput): Mail {
  const start = formatPeriod(input.periodStart);
  const end = formatPeriod(input.periodEnd);
  const period = start && end ? `${start} ~ ${end}` : "내 이용권 화면에서 확인해 주세요";
  return {
    to: input.to,
    subject: `[부스벨] ${input.planName} 이용권이 준비됐습니다`,
    text: [
      `${input.planName} 결제가 확인되어 이용권이 준비됐습니다.`,
      "",
      `이용 기간: ${period}`,
      `결제 금액: ${formatWon(input.amount)}`,
      "",
      `내 이용권: ${appUrl()}/app/account/billing`,
      "",
      "시작일 전에도 메뉴와 기기를 미리 준비할 수 있습니다.",
    ].join("\n"),
    html: shell(
      "이용권이 준비됐습니다",
      `<p>${escape(input.planName)} 결제가 확인됐습니다. 시작일 전에도 메뉴와 기기를 미리 준비할 수 있어요.</p>`
      + `<p style="background:#f4f6f3;border-radius:8px;padding:12px 16px"><b>이용 기간</b><br>${escape(period)}<br><b>결제 금액</b><br>${escape(formatWon(input.amount))}</p>`,
      "내 이용권 보기",
      "/app/account/billing",
    ),
  };
}

export type RefundMailInput = { to: string; planName: string; amount: number };

export function refundCompletedMail(input: RefundMailInput): Mail {
  return {
    to: input.to,
    subject: "[부스벨] 환불이 완료되어 이용권이 종료됐습니다",
    text: [
      `${input.planName} 환불이 확인되어 이용권이 종료됐습니다.`,
      "",
      `환불 금액: ${formatWon(input.amount)}`,
      "실제 입금 시점은 결제 수단에 따라 다를 수 있습니다.",
      "",
      `내 이용권: ${appUrl()}/app/account/billing`,
    ].join("\n"),
    html: shell(
      "환불이 완료됐습니다",
      `<p>${escape(input.planName)} 환불이 확인되어 이용권이 종료됐습니다.</p>`
      + `<p style="background:#f4f6f3;border-radius:8px;padding:12px 16px"><b>환불 금액</b><br>${escape(formatWon(input.amount))}</p>`
      + `<p style="font-size:13px;color:#666">실제 입금 시점은 결제 수단에 따라 다를 수 있습니다.</p>`,
      "내 이용권 보기",
      "/app/account/billing",
    ),
  };
}
