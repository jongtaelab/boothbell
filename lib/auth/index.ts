/**
 * 인증 — 밖에서 쓰는 것만 내보낸다.
 * 화면·Server Action 은 여기서만 가져온다. lib/auth/* 를 직접 import 하지 않는다.
 */
export { signUp, type AuthResult } from "./sign-up";
export { logIn, LOGIN_FAILED } from "./log-in";
export {
  requestPasswordReset, resetPassword,
  RESET_REQUESTED, RESET_LINK_INVALID, RESET_MINUTES,
  type PendingResetMail, type ResetResult,
} from "./reset";
export { revokeSession, type ResolvedSession } from "./session";
export { getSession, requireAccount, requireOwner, boothContext, accountAccess } from "./current";
export { setSessionCookie, clearSessionCookie } from "./cookie";
export { clientMeta } from "./request";
export { type ClientMeta } from "./audit";
export { firstError, resetRequestInput, safeNextPath } from "./validate";
export {
  EMAIL_VERIFY_INVALID, EMAIL_VERIFY_MINUTES, requestEmailVerification, verifyEmail,
  type PendingVerificationMail,
} from "./email-verification";
