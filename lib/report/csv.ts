/**
 * 스프레드시트에서 =,+,-,@ 로 시작하는 값을 수식으로 실행하지 못하게 한다.
 * 앞에 공백·탭·줄바꿈이 붙어 있어도 막는다. 숫자는 음수여도 수식이 아니므로 그대로 둔다.
 */
export function csvCell(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return `"${value}"`;
  const raw = String(value ?? "");
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
