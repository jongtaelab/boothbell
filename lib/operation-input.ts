/** Do not silently turn negative/decimal/non-numeric amounts into valid cash. */
export function operationInputError(value: string, minimum?: number): string | null {
  if (minimum === undefined) {
    if (!value.trim()) return "사유를 입력해 주세요.";
    return value.trim().length > 200 ? "사유는 200자까지 입력해 주세요." : null;
  }
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value.trim())) return "현금을 0 이상의 정수로 입력해 주세요.";
  const amount = Number(value.replace(/,/g, ""));
  if (!Number.isSafeInteger(amount) || amount > 100_000_000) return "현금은 1억 원 이하로 입력해 주세요.";
  return amount < minimum ? "주문 금액보다 적어요." : null;
}
