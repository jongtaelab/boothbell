const PAIRING_CODE_PATTERN = /^\d{6}$/;

/**
 * QR에 담을 일회용 연결 주소.
 * 코드는 fragment에 두어 HTTP 요청·서버 로그에 실리지 않게 한다.
 */
export function pairingQrUrl(pairUrl: string, code: string): string {
  if (!PAIRING_CODE_PATTERN.test(code)) throw new Error("Invalid pairing code");
  const url = new URL(pairUrl);
  url.hash = new URLSearchParams({ code }).toString();
  return url.toString();
}

/** 페어링 화면이 자동 입력해도 되는 정상적인 6자리만 반환한다. */
export function pairingCodeFromHash(hash: string): string | null {
  const code = new URLSearchParams(hash.replace(/^#/, "")).get("code");
  return code && PAIRING_CODE_PATTERN.test(code) ? code : null;
}
