/**
 * A1 가입 — 이메일 6자리 코드를 맞혀야 부스 1개 + owner 계정 1개 + 세션이 생긴다 (2026-09-16 · D-092).
 *
 *   ① requestSignUpCode  폼 검증 → 가입 대기(signup_challenge) 저장 → 보낼 코드를 돌려준다 (메일은 Action 이 보낸다)
 *   ② confirmSignUp      코드 확인 → 부스·계정(email_verified = true)·세션을 **한 트랜잭션**에서 만든다
 *   ③ resendSignUpCode   같은 대기 건으로 새 코드. 그 대기 건의 이전 코드는 즉시 무효 (다른 대기 건은 건드리지 않는다)
 *
 * ★ 예외 ② — 가입 시점엔 부스가 아직 없다. system 으로 만든다 (AUTH_EXCEPTIONS).
 * ★ 인증 안 된 계정이 새로 생기지 않는다. 그래서 A4(/verify) 화면이 없다.
 * ★ 예전 방식으로 만들어져 인증이 안 된 owner 계정은, 같은 이메일로 코드를 맞히면 **그 부스째 지우고** 새로 만든다.
 *   코드를 맞혔다 = 그 이메일의 주인이다. 단 운영·결제·탈퇴 흔적이 하나라도 있으면 지우지 않는다 (emailState).
 * ★ 비밀번호 해시는 트랜잭션을 열기 **전에** 계산한다. 계산 동안 커넥션을 쥐지 않는다.
 * ★ 메일은 여기서 보내지 않는다. 보낼 내용만 돌려준다 — 테스트는 반환값으로 코드를 받는다 (발송 0).
 */
import { randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { DomainError } from "@/lib/db/context";
import { account, booth, signupChallenge } from "@/lib/db/schema";
import { findSchool } from "@/lib/schools/catalog";
import { resolveAffiliation, type Affiliation, type AffiliationField } from "@/lib/schools/affiliation";
import type { Tx } from "@/lib/db/tx";
import { ipKey, writeAuthAudit, type ClientMeta } from "./audit";
import {
  SIGNUP_CODE_MAX_ATTEMPTS, SIGNUP_CODE_MAX_SENDS, SIGNUP_CODE_MINUTES, SIGNUP_CODE_RESEND_SECONDS,
  hashSignupSecret, newChallengeToken, newEmailCode, sameHash, signupCodeHash, validChallengeToken, validEmailCode,
} from "./email-code";
import { isUniqueViolation } from "./errors";
import { hashPassword } from "./password";
import { createSession } from "./session";
import { assumeAuthenticatedAccount, authSystem } from "./system";
import { signUpBlocked, signUpCodeBlocked } from "./throttle";
import { firstError, signUpInput } from "./validate";

export type SignUpCodeResult =
  | { ok: true; challengeToken: string; expiresAt: Date; mail: PendingSignUpCodeMail }
  | { ok: false; error: string; field?: SignUpField };

export type SignUpField = "email" | "password" | "boothName" | AffiliationField;

export type PendingSignUpCodeMail = { to: string; code: string };

export type ConfirmSignUpResult =
  | { ok: true; token: string; expiresAt: Date }
  /** restart: 이 가입 요청은 더 쓸 수 없다(만료·폐기·사용) — 화면은 처음 단계로 돌아간다 */
  | { ok: false; error: string; restart?: boolean };

export const SIGNUP_EMAIL_TAKEN = "이미 가입된 이메일입니다. 로그인해 주세요.";
export const SIGNUP_CODE_EXPIRED = "인증 코드가 만료되었습니다. 처음부터 다시 시도해 주세요.";
export const SIGNUP_CODE_WRONG = "인증 코드가 올바르지 않습니다.";
export const SIGNUP_TOO_MANY = "가입 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.";

/** 어드민 표시용 식별자 (공개 URL 아님 — 05 §booth). 한글 부스명에서 만들 수 없어 무작위로 */
const newSlug = () => `bb-${randomBytes(5).toString("hex")}`;

/** 같은 이메일의 가입 요청·확인이 겹치지 않게 트랜잭션 잠금. */
async function lockEmail(tx: Tx, email: string) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('signup-email:' || ${email}, 0))`);
}

type EmailState = { kind: "free" } | { kind: "taken" } | { kind: "replaceable"; boothId: string; accountId: string };

/**
 * 이 이메일로 가입할 수 있나.
 *   free        계정 없음
 *   replaceable 예전 방식으로 만든 **인증 안 된 owner** 이고, 그 부스에 지우면 안 되는 것이 없다
 *   taken       그 밖의 모든 경우 — 보수적으로 막는다. 막힌 사람은 문의로 푼다
 *
 * "지우면 안 되는 것" 판단은 DB 함수 signup_booth_replaceable (drizzle/0017) 이 한다.
 * ★ 여기서 직접 세지 않는다. system 문맥에 SELECT 정책이 없는 테이블(menu_item 등)은
 *   **에러 없이 0행**이 나와 지워도 된다고 잘못 판단한다.
 */
async function emailState(tx: Tx, email: string): Promise<EmailState> {
  const [row] = await tx.select({
    accountId: account.id, boothId: account.boothId, role: account.role, verified: account.emailVerified,
  }).from(account).where(eq(account.email, email)).limit(1);
  if (!row) return { kind: "free" };
  if (row.verified || row.role !== "owner") return { kind: "taken" };
  const rows = await tx.execute(sql`SELECT signup_booth_replaceable(${row.boothId}) AS ok`);
  const ok = (rows as unknown as { ok: boolean }[])[0]?.ok === true;
  return ok ? { kind: "replaceable", boothId: row.boothId, accountId: row.accountId } : { kind: "taken" };
}

/** ① 폼을 받아 가입 대기를 만든다. 코드는 반환값으로만 나간다. */
export async function requestSignUpCode(raw: unknown, meta: ClientMeta): Promise<SignUpCodeResult> {
  const parsed = signUpInput.safeParse(raw);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0] as SignUpField | undefined;
    return { ok: false, error: firstError(parsed.error), field };
  }
  const { email, password, boothName, ...affiliationInput } = parsed.data;
  // 소속 (D-093) — 학교 코드는 목록과 대조하고 이름·구분은 목록에서 채운다. 클라이언트 값을 믿지 않는다
  const affiliation = resolveAffiliation(affiliationInput);
  if (!affiliation.ok) return { ok: false, error: affiliation.error, field: affiliation.field };
  const passwordHash = await hashPassword(password);

  return authSystem("requestSignUpCode", async (tx) => {
    if (await signUpBlocked(tx, meta) || await signUpCodeBlocked(tx, meta)) {
      return { ok: false, error: SIGNUP_TOO_MANY } as const;
    }
    await lockEmail(tx, email);
    if ((await emailState(tx, email)).kind === "taken") {
      return { ok: false, error: SIGNUP_EMAIL_TAKEN, field: "email" } as const;
    }
    // 한 주소에 메일을 퍼붓지 못하게 — 같은 IP 에서 1시간 5건 · 모든 IP 합쳐 1시간 15건.
    // ★ 다른 사람의 요청을 죽이지 않는다. 예전에는 새 요청이 같은 이메일의 대기 건을 폐기했는데,
    //   그러면 남이 내 주소로 요청만 넣어도 내 코드가 무효가 된다. 대기 건은 각자 자기 쿠키로만 확인한다.
    const [recent] = await tx.select({
      mine: sql<number>`count(*) FILTER (WHERE ${signupChallenge.ip} = ${ipKey(meta)})::int`,
      all: count(),
    }).from(signupChallenge).where(and(
      eq(signupChallenge.email, email), gt(signupChallenge.createdAt, sql`now() - interval '1 hour'`),
    ));
    if (Number(recent?.mine ?? 0) >= 5 || Number(recent?.all ?? 0) >= 15) return { ok: false, error: SIGNUP_TOO_MANY } as const;

    const challengeToken = newChallengeToken();
    const code = newEmailCode();
    const challengeHash = hashSignupSecret(challengeToken, "challenge");
    const expiresAt = new Date(Date.now() + SIGNUP_CODE_MINUTES * 60 * 1000);
    await tx.insert(signupChallenge).values({
      email, passwordHash, boothName, challengeHash, ...affiliation.value,
      codeHash: signupCodeHash(challengeHash, code),
      expiresAt, ip: ipKey(meta),
    });
    await writeAuthAudit(tx, { action: "auth.signup_code_requested", meta });
    return { ok: true, challengeToken, expiresAt, mail: { to: email, code } } as const;
  });
}

type LiveChallenge = typeof signupChallenge.$inferSelect;

/**
 * 대기 행의 소속을 부스에 넣을 값으로. ① 에서 이미 검증했다.
 * 그 사이 배포로 학교 목록에서 코드가 빠졌으면 **직접 입력한 학교처럼** 이름만 남긴다 — 가입을 막지 않는다.
 * event_kind 가 없는 행(0018 이전)은 소속 없이 만든다.
 */
function affiliationOf(row: LiveChallenge): Partial<Affiliation> {
  if (!row.eventKind) return {};
  const base = {
    eventKind: row.eventKind, schoolCode: row.schoolCode, schoolName: row.schoolName,
    schoolKind: row.schoolKind, department: row.department, eventName: row.eventName,
  };
  if (row.schoolCode) {
    const school = findSchool(row.schoolCode);
    if (!school || school.closed) return { ...base, schoolCode: null, schoolKind: null };
  }
  return base;
}

/** 살아 있는 가입 대기를 잠그고 가져온다. 만료·사용·폐기된 것은 없는 것과 같다. */
async function lockLive(tx: Tx, challengeToken: string): Promise<LiveChallenge | null> {
  const [row] = await tx.select().from(signupChallenge).where(and(
    eq(signupChallenge.challengeHash, hashSignupSecret(challengeToken, "challenge")),
    isNull(signupChallenge.usedAt),
    isNull(signupChallenge.revokedAt),
    gt(signupChallenge.expiresAt, sql`clock_timestamp()`),
  )).for("update").limit(1);
  return row ?? null;
}

/** ② 코드를 확인하고 부스·계정·세션을 만든다. */
export async function confirmSignUp(challengeToken: unknown, code: unknown, meta: ClientMeta): Promise<ConfirmSignUpResult> {
  if (!validChallengeToken(challengeToken)) return { ok: false, error: SIGNUP_CODE_EXPIRED, restart: true };
  const input = typeof code === "string" ? code.replace(/\s/g, "") : "";
  if (!validEmailCode(input)) return { ok: false, error: "메일로 받은 6자리 숫자를 입력해 주세요." };

  try {
    return await authSystem("confirmSignUp", async (tx) => {
      const row = await lockLive(tx, challengeToken);
      if (!row) return { ok: false, error: SIGNUP_CODE_EXPIRED, restart: true } as const;
      if (!sameHash(row.codeHash, signupCodeHash(row.challengeHash, input))) {
        const attempts = row.attempts + 1;
        const exhausted = attempts >= SIGNUP_CODE_MAX_ATTEMPTS;
        // ★ 실패도 커밋해야 시도 수가 쌓인다 — 던지지 않고 값으로 돌려준다
        await tx.update(signupChallenge)
          .set({ attempts, ...(exhausted ? { revokedAt: sql`now()` } : {}) })
          .where(eq(signupChallenge.id, row.id));
        return exhausted
          ? { ok: false, error: "코드를 여러 번 틀려 가입 요청이 취소되었습니다. 처음부터 다시 시도해 주세요.", restart: true } as const
          : { ok: false, error: `${SIGNUP_CODE_WRONG} (남은 횟수 ${SIGNUP_CODE_MAX_ATTEMPTS - attempts}번)` } as const;
      }
      await tx.update(signupChallenge).set({ usedAt: sql`now()` }).where(eq(signupChallenge.id, row.id));

      await lockEmail(tx, row.email);
      const state = await emailState(tx, row.email);
      if (state.kind === "taken") return { ok: false, error: SIGNUP_EMAIL_TAKEN, restart: true } as const;
      if (state.kind === "replaceable") {
        // 부스를 지우면 계정·세션·메뉴 등은 FK CASCADE 로 함께 지워진다. 감사 로그는 FK 가 없어 남는다.
        await tx.delete(booth).where(eq(booth.id, state.boothId));
        await writeAuthAudit(tx, {
          action: "auth.signup_replaced_unverified", meta, boothId: state.boothId, accountId: state.accountId,
        });
      }

      const [b] = await tx.insert(booth).values({ name: row.boothName, slug: newSlug(), ...affiliationOf(row) }).returning({ id: booth.id });
      if (!b) throw new DomainError("부스를 만들지 못했습니다.", { code: "BOOTH_CREATE_FAILED", status: 500 });
      const [a] = await tx.insert(account).values({
        boothId: b.id,
        email: row.email,
        passwordHash: row.passwordHash,
        role: "owner",
        name: row.email.split("@")[0] ?? "대표",
        emailVerified: true,
      }).returning({ id: account.id });
      if (!a) throw new DomainError("계정을 만들지 못했습니다.", { code: "ACCOUNT_CREATE_FAILED", status: 500 });

      const s = await createSession(tx, { boothId: b.id, accountId: a.id, meta });
      await assumeAuthenticatedAccount(tx, { boothId: b.id, accountId: a.id });
      await writeAuthAudit(tx, { action: "auth.signup", meta, boothId: b.id, accountId: a.id, byAccount: true });
      return { ok: true, ...s } as const;
    });
  } catch (e) {
    // 이메일 잠금 밖에서 다른 경로(팀 초대 수락)가 같은 주소를 먼저 만든 경우. 트랜잭션이 롤백되어 부스도 안 남는다.
    if (isUniqueViolation(e, "account_email_uq")) return { ok: false, error: SIGNUP_EMAIL_TAKEN, restart: true };
    throw e;
  }
}

/**
 * ③ 같은 가입 요청으로 새 코드. 이전 코드는 즉시 무효.
 * ★ 시도 수(attempts)는 초기화하지 않는다 — 재발송만 눌러 추측 횟수를 늘리지 못하게.
 * 보내지 않을 때(간격·횟수·만료)는 null — 화면은 같은 응답을 보여준다.
 */
export async function resendSignUpCode(challengeToken: unknown, meta: ClientMeta): Promise<PendingSignUpCodeMail | null> {
  if (!validChallengeToken(challengeToken)) return null;
  return authSystem("resendSignUpCode", async (tx) => {
    // 재발송도 메일이 나간다 — 코드 요청과 같은 IP 제한에 넣는다
    if (await signUpCodeBlocked(tx, meta)) return null;
    const row = await lockLive(tx, challengeToken);
    if (!row || row.sentCount >= SIGNUP_CODE_MAX_SENDS) return null;
    const code = newEmailCode();
    // 간격 조건을 UPDATE 의 WHERE 에 둔다 — 두 요청이 동시에 와도 한 쪽만 새 코드를 얻는다
    const [fresh] = await tx.update(signupChallenge)
      .set({ codeHash: signupCodeHash(row.challengeHash, code), sentCount: row.sentCount + 1, lastSentAt: sql`now()` })
      .where(and(
        eq(signupChallenge.id, row.id),
        sql`${signupChallenge.lastSentAt} < now() - make_interval(secs => ${SIGNUP_CODE_RESEND_SECONDS})`,
      ))
      .returning({ id: signupChallenge.id });
    if (!fresh) return null;
    await writeAuthAudit(tx, { action: "auth.signup_code_resent", meta });
    return { to: row.email, code };
  });
}
