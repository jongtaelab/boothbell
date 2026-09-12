import { z } from "zod";

const blank = (value: unknown) => value === "" || value === undefined ? undefined : value;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
export const auditQuery = z.object({
  action: z.preprocess(blank, z.string().max(100).regex(/^[a-z][a-z0-9_.]*$/).optional()),
  boothId: z.preprocess(blank, z.string().uuid().optional()),
  from: z.preprocess(blank, day.optional()),
  to: z.preprocess(blank, day.optional()),
  at: z.preprocess(blank, z.string().datetime().optional()),
  page: z.preprocess((value) => blank(value) ?? 1, z.coerce.number().int().min(1).max(10000)),
}).refine((value) => !value.from || !value.to || value.from <= value.to, "시작일은 종료일보다 늦을 수 없습니다.");
export type AuditQuery = z.output<typeof auditQuery>;
export const AUDIT_PAGE_SIZE = 50;
export function auditDateRange(query: AuditQuery) {
  return {
    from: query.from ? new Date(`${query.from}T00:00:00+09:00`) : undefined,
    until: query.to ? new Date(new Date(`${query.to}T00:00:00+09:00`).getTime() + 86400000) : undefined,
  };
}
