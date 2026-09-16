/**
 * 인증 입력 검증.
 *
 * ★ 이메일을 소문자로 바꾸는 곳은 **여기 한 곳**이다.
 *   account_email_uq 는 대소문자를 구분한다 — 여기를 안 거치면
 *   `A@x.com` 과 `a@x.com` 이 두 계정이 된다.
 */
import { z } from "zod";
import { affiliationFields } from "@/lib/schools/affiliation";

export const email = z
  .string({ required_error: "이메일을 입력해 주세요." })
  .trim()
  .toLowerCase()
  .max(254, "이메일이 너무 깁니다.")
  .email("이메일 형식이 올바르지 않습니다.");

/**
 * 10자 이상 (04 §5.1). 그 밖의 복잡도 규칙은 두지 않는다.
 * 128자 상한은 해시 계산에 엄청난 입력을 밀어넣는 것을 막는다.
 */
export const newPassword = z
  .string({ required_error: "비밀번호를 입력해 주세요." })
  .min(10, "비밀번호는 10자 이상이어야 합니다.")
  .max(128, "비밀번호는 128자 이하여야 합니다.");

export const boothName = z
  .string({ required_error: "부스 이름을 입력해 주세요." })
  .trim()
  .min(1, "부스 이름을 입력해 주세요.")
  .max(40, "부스 이름은 40자 이하여야 합니다.");

/**
 * A1 — 필수 입력은 "어디서 여는 부스인가" 선택 1 + 학교 검색 1 까지만 늘린다 (D-093).
 * 축제 전날 밤에 가입하는 사람이 주 타깃이다 (07 A1). 학교 코드 대조는 sign-up.ts 가 한다.
 * 필드 순서가 화면 순서다 — 첫 오류가 화면 위쪽 칸을 가리키게.
 */
export const signUpInput = z.object({ ...affiliationFields, boothName, email, password: newPassword });

/** A2 — 길이 하한을 걸지 않는다. 틀린 비밀번호와 짧은 비밀번호를 구분해 알려주지 않는다 */
export const logInInput = z.object({
  email: z.string().trim().toLowerCase().max(254),
  password: z.string().max(128),
});

export const resetRequestInput = z.object({ email });

export const resetInput = z.object({ token: z.string().max(64), password: newPassword });

/**
 * 로그인·이메일 인증 후 돌아갈 곳. 같은 사이트의 계정 화면만 허용한다.
 * `//evil.com` · `/\\evil.com` · `https://…` 로 다른 사이트에 보내지 못하게 (open redirect).
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string") return "/app";
  if (/^\/app(\/[A-Za-z0-9/_-]*)?$/.test(value)) return value;
  if (value === "/plans" || value === "/billing/return") return value;
  return "/app";
}

/** zod 실패를 화면에 보여줄 첫 메시지 하나로 */
export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "입력을 확인해 주세요.";
}
