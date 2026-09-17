import { describe, expect, it } from "vitest";
import {
  actorTypeLabel,
  auditActionLabel,
  auditFieldLabel,
  boothStatusLabel,
  checkoutStatusLabel,
  deliveryStatusLabel,
  emailTemplateLabel,
  healthTone,
  jobLabel,
  kioskModeLabel,
  planLabel,
  subscriptionStatusLabel,
  targetTypeLabel,
} from "@/lib/admin/labels";

describe("관리자 한국어 표시", () => {
  it("운영 상태와 사건 코드를 사람이 읽는 문구로 바꾼다", () => {
    expect(boothStatusLabel("active")).toBe("운영 가능");
    expect(subscriptionStatusLabel("grace")).toBe("유예 기간");
    expect(checkoutStatusLabel("conflict")).toBe("결제 정보 불일치");
    expect(deliveryStatusLabel("failed")).toBe("최종 실패");
    expect(auditActionLabel("order.status_changed")).toBe("주문 상태 변경");
    expect(actorTypeLabel("superadmin")).toBe("관리자");
    expect(targetTypeLabel("business_day")).toBe("영업일");
    expect(auditFieldLabel("payment_method")).toBe("결제 방식");
    expect(kioskModeLabel("display")).toBe("조리·호출 화면");
    expect(planLabel("festival-large")).toBe("대형 축제 이용권");
    expect(emailTemplateLabel("subscription-activated")).toBe("이용권 활성화 안내");
  });

  it("알 수 없는 원본 코드는 숨기지 않고 안전한 대체 문구로 남긴다", () => {
    expect(boothStatusLabel("future_state")).toBe("알 수 없음 (future_state)");
    expect(auditActionLabel("future.action")).toBe("기타 기록 (future.action)");
    expect(healthTone("failed")).toBe("danger");
  });

  it("운영 작업 이름을 한국어로 보여 준다", () => {
    expect(jobLabel("monitor-jobs")).toBe("운영 작업 감시");
    expect(jobLabel("process-webhooks")).toBe("결제 웹훅 처리");
  });
});
