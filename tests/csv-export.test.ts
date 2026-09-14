import { describe, expect, it } from "vitest";
import { csvCell } from "@/lib/report/csv";

describe("CSV 셀 안전화", () => {
  it.each(["=1+1", "+cmd", "-2+3", "@SUM(A1)", "\t=cmd", "\r=cmd", "\n=cmd"])("수식 시작 문자를 무력화한다: %s", (value) => {
    expect(csvCell(value)).toBe(`"'${value}"`);
  });

  it.each([" =1+1", "  @SUM(A1)", " \t-2+3"])("앞 공백 뒤의 수식 시작 문자도 무력화한다: %j", (value) => {
    expect(csvCell(value)).toBe(`"'${value}"`);
  });

  it("숫자는 음수여도 숫자 그대로 둔다", () => {
    expect(csvCell(-3000)).toBe('"-3000"');
    expect(csvCell(13000)).toBe('"13000"');
  });

  it("따옴표를 CSV 규칙대로 이스케이프한다", () => {
    expect(csvCell('취소 "테스트"')).toBe('"취소 ""테스트"""');
  });
});
