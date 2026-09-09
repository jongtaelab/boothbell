import { describe, expect, it } from "vitest";
import { QUEUE_MAX } from "@/lib/queue";
import * as queue from "@/lib/queue";

describe("영업일", () => {
  // 영업일은 시각으로 자르지 않는다. 「영업 시작」 버튼이 연 business_day 의 service_date 를 쓴다 (D-068)
  it("serviceDateOf 는 없다 — 영업일은 business_day 에서 온다", () => {
    expect("serviceDateOf" in queue).toBe(false);
  });
});

describe("대기번호", () => {
  it("999 를 넘지 않는다 — 입금자명으로 쓰기 불편하다", () => {
    expect(QUEUE_MAX).toBe(999);
  });
});
