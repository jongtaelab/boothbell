import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { boothContext, requireOwner } from "@/lib/auth";
import { orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { PAYMENT_METHOD_LABEL, STATUS_LABEL } from "@/lib/order-status";

const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;

export async function GET(request: NextRequest) {
  const session = await requireOwner();
  const parsed = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success || parsed.data.from > parsed.data.to) return NextResponse.json({ error: "날짜를 확인해 주세요" }, { status: 400 });
  const rows = await withBooth(boothContext(session), (tx) => orders.listForDateRange(tx, parsed.data.from, parsed.data.to));
  const lines = [
    ["영업일", "대기번호", "상태", "결제방법", "주문금액", "접수시각", "취소사유"],
    ...rows.map((row) => [row.serviceDate, row.queueNumber, STATUS_LABEL[row.status], PAYMENT_METHOD_LABEL[row.paymentMethod], row.totalAmount, row.createdAt.toISOString(), row.cancelReason ?? ""]),
  ];
  const csv = `\uFEFF${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}`;
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="boothbell-${parsed.data.from}-${parsed.data.to}.csv"`, "cache-control": "private, no-store" } });
}
