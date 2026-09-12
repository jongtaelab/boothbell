import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { accountAccess, boothContext, requireOwner } from "@/lib/auth";
import { orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { PAYMENT_METHOD_LABEL, STATUS_LABEL } from "@/lib/order-status";
import { assertAuthorized } from "@/lib/policy";
import { csvCell } from "@/lib/report/csv";

export async function GET(request: NextRequest) {
  const session = await requireOwner();
  assertAuthorized(accountAccess(session), "report.export");
  const parsed = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success || parsed.data.from > parsed.data.to) return NextResponse.json({ error: "날짜를 확인해 주세요" }, { status: 400 });
  const days = (Date.parse(`${parsed.data.to}T00:00:00Z`) - Date.parse(`${parsed.data.from}T00:00:00Z`)) / 86_400_000;
  if (days > 92) return NextResponse.json({ error: "한 번에 93일까지만 내려받을 수 있습니다" }, { status: 400 });
  const rows = await withBooth(boothContext(session), (tx) => orders.listForDateRange(tx, parsed.data.from, parsed.data.to, 50_001));
  if (rows.length > 50_000) return NextResponse.json({ error: "주문이 5만 건을 넘어 기간을 나눠 주세요" }, { status: 413 });
  const lines = [
    ["영업일", "대기번호", "상태", "결제방법", "주문금액", "환불금액", "환불완료", "접수시각", "취소시각", "취소사유"],
    ...rows.map((row) => [
      row.serviceDate, row.queueNumber, STATUS_LABEL[row.status], PAYMENT_METHOD_LABEL[row.paymentMethod],
      row.totalAmount, row.refundAmount ?? "", row.refundDone ? "예" : "아니오", row.createdAt.toISOString(),
      row.cancelledAt?.toISOString() ?? "", row.cancelReason ?? "",
    ]),
  ];
  const csv = `\uFEFF${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}`;
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="boothbell-${parsed.data.from}-${parsed.data.to}.csv"`, "cache-control": "private, no-store" } });
}
