/**
 * 인증 — 밖에서 쓰는 것만 내보낸다.
 * 화면·Server Action 은 여기서만 가져온다. lib/auth/* 를 직접 import 하지 않는다.
 */
export {
  requestSignUpCode, confirmSignUp, resendSignUpCode,
  SIGNUP_EMAIL_TAKEN, type SignUpCodeResult, type ConfirmSignUpResult, type PendingSignUpCodeMail,
} from "./sign-up";
export { SIGNUP_CODE_MINUTES, SIGNUP_CODE_RESEND_SECONDS } from "./email-code";
export { logIn, type LogInResult, type LogInFailureReason } from "./log-in";
export {
  requestPasswordReset, resetPassword,
  RESET_REQUESTED, RESET_LINK_INVALID, RESET_MINUTES,
  type PendingResetMail, type ResetResult,
} from "./reset";
export { revokeSession, type ResolvedSession } from "./session";
export { getSession, requireAccount, requireOwner, boothContext, accountAccess } from "./current";
export {
  setSessionCookie, clearSessionCookie,
  setSignupChallengeCookie, readSignupChallengeCookie, clearSignupChallengeCookie,
} from "./cookie";
export { clientMeta } from "./request";
export { type ClientMeta } from "./audit";
export { firstError, resetRequestInput, safeNextPath } from "./validate";
