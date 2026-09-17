import { describe, expect, it } from "vitest";
import { pairingCodeFromHash, pairingQrUrl } from "@/lib/kiosk/pairing-url";

describe("기기 연결 QR URL", () => {
  it("연결 코드를 서버로 전송되지 않는 fragment에 담는다", () => {
    const url = pairingQrUrl("https://boothbell.example/k/pair", "671016");
    expect(url).toBe("https://boothbell.example/k/pair#code=671016");
    expect(new URL(url).search).toBe("");
  });

  it("정상적인 6자리 숫자만 자동 입력한다", () => {
    expect(pairingCodeFromHash("#code=671016")).toBe("671016");
    expect(pairingCodeFromHash("#code=12345")).toBeNull();
    expect(pairingCodeFromHash("#code=12345a")).toBeNull();
    expect(pairingCodeFromHash("#other=671016")).toBeNull();
  });

  it("비정상적인 코드로 QR URL을 만들지 않는다", () => {
    expect(() => pairingQrUrl("https://boothbell.example/k/pair", "12345a")).toThrow("Invalid pairing code");
  });
});
