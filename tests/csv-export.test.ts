import { describe, expect, it } from "vitest";
import { csvCell } from "@/lib/report/csv";

describe("CSV 셀 안전화", () => {
  it.each(["=1+1", "+cmd", "-2+3", "@SUM(A1)", "\t=cmd", "\r=cmd", "\n=cmd"])("수식 시작 문자를 무력화한다: %s", (value) => {
    expect(csvCell(value)).toBe(`"'${value}"`);
  });

  it("따옴표를 CSV 규칙대로 이스케이프한다", () => {
    expect(csvCell('취소 "테스트"')).toBe('"취소 ""테스트"""');
  });
});
