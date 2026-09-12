import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aligoProvider } from "@/lib/notify/aligo";

const saved = { ...process.env };
beforeEach(() => {
  process.env.ALIGO_API_KEY = "dummy-key";
  process.env.ALIGO_USER_ID = "dummy-user";
  process.env.ALIGO_SENDER = "0212345678";
});
afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("알리고 provider", () => {
  it("공식 form 형식으로 한 건을 보내고 성공 ID만 반환한다", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ result_code: 1, msg_id: 123, success_cnt: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(aligoProvider().send({ receiver: "01012345678", message: "준비 완료" })).resolves.toEqual({ ok: true, messageId: "123" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://apis.aligo.in/send/");
    expect(String(init.body)).toContain("receiver=01012345678");
    expect(String(init.body)).toContain("msg_type=SMS");
  });

  it("제공자 message나 전화번호를 오류 결과로 돌려주지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ result_code: -101, message: "secret 01012345678" }), { status: 200 })));
    const result = await aligoProvider().send({ receiver: "01012345678", message: "준비 완료" });
    expect(result).toEqual({ ok: false, code: "ALIGO_-101", retryable: false });
    expect(JSON.stringify(result)).not.toContain("01012345678");
  });

  it("네트워크 오류만 재시도 대상으로 분류한다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline 01012345678"); }));
    const result = await aligoProvider().send({ receiver: "01012345678", message: "준비 완료" });
    expect(result).toEqual({ ok: false, code: "NETWORK_TypeError", retryable: true });
    expect(JSON.stringify(result)).not.toContain("01012345678");
  });
});
