"use client";

import { useActionState, useEffect, useState } from "react";
import { Button, InputOTP, InputOTPGroup, InputOTPSlot, Label } from "@/components/ui";
import { pairingCodeFromHash } from "@/lib/kiosk/pairing-url";
import { pairAction } from "./actions";

export function PairForm() {
  const [state, action, pending] = useActionState(pairAction, null);
  const [code, setCode] = useState("");
  const error = state?.ok === false ? state.error : undefined;
  useEffect(() => {
    const scannedCode = pairingCodeFromHash(window.location.hash);
    if (!scannedCode) return;
    const fill = window.setTimeout(() => setCode(scannedCode), 0);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    return () => window.clearTimeout(fill);
  }, []);
  return (
    <form action={action} className="mt-8 space-y-6">
      <div className="space-y-3">
        <Label htmlFor="pair-code">6자리 연결 코드</Label>
        <InputOTP id="pair-code" name="code" value={code} onChange={setCode} maxLength={6} inputMode="numeric" pattern="[0-9]*" required autoFocus aria-describedby={error ? "pair-error" : "pair-help"}>
          <InputOTPGroup className="w-full justify-center"><InputOTPSlot index={0} /><InputOTPSlot index={1} /><InputOTPSlot index={2} /><InputOTPSlot index={3} /><InputOTPSlot index={4} /><InputOTPSlot index={5} /></InputOTPGroup>
        </InputOTP>
        {error ? <p id="pair-error" role="alert" className="text-sm font-medium text-danger">{error}</p> : <p id="pair-help" className="text-sm text-ink-600">부스 운영자 화면의 ‘기기 관리’에서 코드를 확인하세요.</p>}
      </div>
      <Button type="submit" size="lg" className="w-full" loading={pending} loadingText="연결하는 중">기기 연결</Button>
    </form>
  );
}
