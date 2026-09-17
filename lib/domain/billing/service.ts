import "server-only";

import { accountAccess, boothContext, type ResolvedSession } from "@/lib/auth";
import { DomainError } from "@/lib/db/context";
import { billing } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { assertAuthorized } from "@/lib/policy";
import { checkoutUrlWithReference, planCatalogEntry } from "@/lib/billing/catalog.server";
import { festivalPeriod, todayInSeoul } from "@/lib/billing/period";
import { festivalPlanByKey } from "@/lib/billing/plans";
import { createReference, hashReference } from "@/lib/billing/reference";
import { resolveEntitlement } from "@/lib/subscription";

/**
 * 결제 시작 — 브라우저가 보낸 값은 **plan key 와 시작일뿐**이다.
 *
 * 가격·상품 ID·결제 URL 은 서버 매핑(`catalog.server.ts`)에서만 읽는다. 브라우저가 금액이나
 * 부스 ID 를 보내도 쓰지 않는다. 기간은 시작일과 플랜 일수로 서버가 다시 계산한다.
 *
 * 열린 결제는 부스당 하나다. 부분 유니크 인덱스(`billing_checkout_open_uq`)가 DB 에서 막고,
 * 여기서는 먼저 확인해 사용자에게 설명한다. → 그로블 폴더 02 §7
 */
export type StartCheckoutInput = { planKey: string; startDate: string };
export type StartCheckoutResult = { checkoutId: string; url: string; expiresAt: string };

/** 결제창을 열어 두는 시간. 이 안에 결제가 끝나지 않으면 다시 시작하게 한다. */
const CHECKOUT_TTL_MINUTES = 60;

export async function startCheckout(
  session: ResolvedSession,
  input: StartCheckoutInput,
): Promise<StartCheckoutResult> {
  assertAuthorized(accountAccess(session), "subscription.checkout");
  if (!session.emailVerified) {
    throw new DomainError("이메일 인증을 완료한 뒤 결제를 시작할 수 있습니다.", { code: "EMAIL_NOT_VERIFIED", status: 403 });
  }

  const plan = festivalPlanByKey(input.planKey);
  if (!plan) throw new DomainError("이용권을 다시 선택해 주세요.", { code: "UNKNOWN_PLAN" });

  const period = festivalPeriod(input.startDate, plan.days);
  if (!period) throw new DomainError("축제 시작일을 다시 확인해 주세요.", { code: "INVALID_START_DATE" });
  if (input.startDate < todayInSeoul()) {
    throw new DomainError("지난 날짜로는 시작할 수 없습니다.", { code: "START_DATE_PAST" });
  }

  // 매핑이 없으면 결제를 열지 않는다. 화면도 같은 판단으로 버튼을 닫아 두지만 서버가 정본이다.
  const entry = planCatalogEntry(plan.key);
  if (!entry) throw new DomainError("아직 결제를 열지 않은 이용권입니다.", { code: "PLAN_NOT_PAYABLE", status: 409 });

  const reference = createReference();

  const created = await withBooth(boothContext(session), async (tx) => {
    const entitlement = await billing.currentEntitlement(tx);
    if (resolveEntitlement(entitlement) !== "none" && resolveEntitlement(entitlement) !== "expired") {
      throw new DomainError("이미 사용할 수 있는 이용권이 있습니다.", { code: "ALREADY_ENTITLED", status: 409 });
    }
    const open = await billing.findOpenCheckout(tx);
    if (open) {
      throw new DomainError(
        "확인 중인 결제가 있습니다. 결제 결과를 먼저 확인해 주세요.",
        { code: "CHECKOUT_IN_PROGRESS", status: 409 },
      );
    }
    return billing.createCheckout(tx, {
      accountId: session.accountId,
      planKey: plan.key,
      expectedAmount: entry.expectedAmount,
      expectedContentId: entry.contentId,
      expectedOptionId: entry.optionId,
      maxCouponDiscount: entry.maxCouponDiscount,
      currency: entry.currency,
      festivalStart: input.startDate,
      periodStart: period.start.toISOString(),
      periodEnd: period.end.toISOString(),
      referenceHash: hashReference(reference),
      expiresAt: new Date(Date.now() + CHECKOUT_TTL_MINUTES * 60 * 1000).toISOString(),
    });
  });

  // 참조값 원문은 여기서 한 번 URL 로 나가고, 우리 쪽에는 해시만 남는다.
  return { checkoutId: created.id, url: checkoutUrlWithReference(entry, reference), expiresAt: created.expires_at };
}
