import { createHash, randomBytes } from "node:crypto";
import { SELLER_REFERENCE_PATTERN } from "./groble-schema";

/**
 * 결제 링크에 붙는 참조값(`?ref=`).
 *
 * 그로블은 이 값을 완료 웹훅의 `sellerReference` 로 그대로 돌려준다. 이것이 **결제와 부스를 잇는 유일한 끈**이다.
 *   - 순차 ID 를 쓰면 남의 결제를 가로챌 수 있다 → 24바이트 난수 (03-pricing §5.3)
 *   - 원문은 DB 에 두지 않는다. 저장은 SHA-256 해시만 — 유출돼도 되돌려 쓸 수 없다
 *   - 허용 문자는 base64url 계열, 1~128자. 형식이 틀리면 결제는 되지만 참조값이 버려진다
 */
const PREFIX = "bb_";

export function createReference(): string {
  return `${PREFIX}${randomBytes(24).toString("base64url")}`;
}

export function isValidReference(value: string): boolean {
  return value.length <= 128 && SELLER_REFERENCE_PATTERN.test(value);
}

export function hashReference(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}
