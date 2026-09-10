/**
 * 세션 쿠키 이름. proxy.ts 도 읽어서 **아무것도 import 하지 않는** 파일로 따로 뒀다.
 *
 * 운영에서는 `__Host-` 접두사를 붙인다. 브라우저가 이 이름의 쿠키는
 * Secure · Path=/ · Domain 없음 일 때만 받아준다 — 하위 도메인이 덮어쓸 수 없다.
 * 로컬(http)에서는 Secure 쿠키가 막히는 브라우저가 있어 접두사 없이 쓴다.
 */
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-bb_session" : "bb_session";
