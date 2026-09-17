"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui";

export function PrintButton({ disabled = false }: { disabled?: boolean }) {
  return (
    <Button type="button" onClick={() => window.print()} disabled={disabled} title={disabled ? "입금 정보를 먼저 저장해 주세요" : undefined}>
      <Printer size={18} /> 인쇄하기
    </Button>
  );
}
