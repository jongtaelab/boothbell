/** 스프레드시트에서 =,+,-,@ 로 시작하는 값을 수식으로 실행하지 못하게 한다. */
export function csvCell(value: unknown): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r\n]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
