/**
 * A1 가입 — 부스 1개 + owner 계정 1개 + 세션.
 *
 * ★ 예외 ② — 가입 시점엔 부스가 아직 없다. system 으로 만든다.
 * ★ 부스와 계정은 **한 트랜잭션**이다. 계정 생성이 실패하면(이메일 중복 등)
 *   부스도 남지 않아야 한다 — 주인 없는 부스가 쌓이면 안 된다.
 * ★ 해시는 트랜잭션을 열기 **전에** 계산한다. 계산 동안 커넥션을 쥐지 않는다.
 */
import { randomBytes } from "node:crypto";
import { DomainError } from "@/lib/db/context";
import { account, booth } from "@/lib/db/schema";
import { resolveAffiliation, type AffiliationField } from "@/lib/schools/affiliation";
import { writeAuthAudit, type ClientMeta } from "./audit";
import { isUniqueViolation } from "./errors";
import { hashPassword } from "./password";
import { createSession } from "./session";
import { assumeAuthenticatedAccount, authSystem } from "./system";
import { signUpBlocked } from "./throttle";
import { firstError, signUpInput } from "./validate";

export type SignUpField = "email" | "password" | "boothName" | AffiliationField;

export type AuthResult =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; error: string; field?: SignUpField; retryAfter?: number };

/** 어드민 표시용 식별자 (공개 URL 아님 — 05 §booth). 한글 부스명에서 만들 수 없어 무작위로 */
const newSlug = () => `bb-${randomBytes(5).toString("hex")}`;

export async function signUp(raw: unknown, meta: ClientMeta): Promise<AuthResult> {
  const parsed = signUpInput.safeParse(raw);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0] as SignUpField | undefined;
    return { ok: false, error: firstError(parsed.error), field };
  }
  const { email, password, boothName, ...affiliationInput } = parsed.data;
  // 학교 코드는 목록(lib/schools/schools.json)과 대조하고, 이름·구분은 목록에서 채운다 — 클라이언트 값을 믿지 않는다
  const affiliation = resolveAffiliation(affiliationInput);
  if (!affiliation.ok) return { ok: false, error: affiliation.error, field: affiliation.field };
  const passwordHash = await hashPassword(password);

  try {
    return await authSystem("signUp", async (tx) => {
      if (await signUpBlocked(tx, meta)) {
        return { ok: false, error: "가입 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." } as const;
      }
      const [b] = await tx.insert(booth).values({ name: boothName, slug: newSlug(), ...affiliation.value })
        .returning({ id: booth.id });
      if (!b) throw new DomainError("부스를 만들지 못했습니다.", { code: "BOOTH_CREATE_FAILED", status: 500 });
      const [a] = await tx.insert(account).values({
        boothId: b.id,
        email,
        passwordHash,
        role: "owner",
        name: email.split("@")[0] ?? "대표",
      }).returning({ id: account.id });
      if (!a) throw new DomainError("계정을 만들지 못했습니다.", { code: "ACCOUNT_CREATE_FAILED", status: 500 });

      const s = await createSession(tx, { boothId: b.id, accountId: a.id, meta });
      await assumeAuthenticatedAccount(tx, { boothId: b.id, accountId: a.id });
      await writeAuthAudit(tx, { action: "auth.signup", meta, boothId: b.id, accountId: a.id, byAccount: true });
      return { ok: true, ...s } as const;
    });
  } catch (e) {
    // 가입은 어차피 "이미 있다" 를 알려준다 (02 §6). 트랜잭션이 롤백되어 부스도 안 남는다.
    if (isUniqueViolation(e, "account_email_uq")) {
      return { ok: false, error: "이미 가입된 이메일입니다. 로그인해 주세요.", field: "email" };
    }
    throw e;
  }
}
