"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button, Input, Label } from "@/components/ui";
import { operationInputError } from "@/lib/operation-input";

type Request = { message: string; input: boolean; minimum?: number };

/** One outstanding request per caller; unmount always cancels awaiting work. */
export function useOperationDialog(blocked = false) {
  const [request, setRequest] = useState<Request | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const resolve = useRef<((value: string | null) => void) | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const inputId = useId();
  useEffect(() => () => { resolve.current?.(null); resolve.current = null; }, []);

  function finish(result: string | null) {
    const pending = resolve.current;
    resolve.current = null;
    setRequest(null);
    pending?.(result);
  }
  function ask(message: string, input: boolean, defaultValue?: string) {
    if (blocked || resolve.current) return Promise.resolve(null);
    const active = document.activeElement;
    if (active instanceof HTMLElement && !active.closest('[role="dialog"], [role="alertdialog"]')) trigger.current = active;
    setValue(defaultValue ?? "");
    setError(null);
    setRequest({ message, input, minimum: defaultValue === undefined ? undefined : Number(defaultValue) });
    return new Promise<string | null>((done) => { resolve.current = done; });
  }
  const restoreFocus = (event: Event) => { event.preventDefault(); if (!resolve.current && trigger.current?.isConnected) trigger.current.focus(); };
  const close = (open: boolean) => { if (!open) finish(null); };
  const cancelButton = <Button type="button" variant="ghost" onClick={() => finish(null)}>취소</Button>;
  const buttons = <>{request?.input ? cancelButton : <AlertDialogCancel variant="ghost" onClick={() => finish(null)}>취소</AlertDialogCancel>}<Button type={request?.input ? "submit" : "button"} disabled={blocked} onClick={request?.input ? undefined : () => finish("confirmed")}>확인</Button></>;
  const dialog = request?.input ? (
    <Dialog open onOpenChange={close}>
      <DialogContent className="bg-white" showCloseButton={false} onCloseAutoFocus={restoreFocus} onPointerDownOutside={(event) => event.preventDefault()}>
        <DialogHeader><DialogTitle>{request.minimum === undefined ? "주문 취소" : "받은 현금 확인"}</DialogTitle><DialogDescription className="whitespace-pre-line text-ink-600">{request.message}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (blocked || !resolve.current) return;
          const invalid = operationInputError(value, request.minimum);
          if (invalid) { setError(invalid); return; }
          finish(request.minimum === undefined ? value.trim() : value.replace(/,/g, "").trim());
        }}>
          <div className="space-y-2"><Label htmlFor={inputId}>{request.minimum === undefined ? "취소 사유" : "받은 현금 (원)"}</Label><Input id={inputId} autoFocus value={value} maxLength={request.minimum === undefined ? 200 : 15} inputMode={request.minimum === undefined ? "text" : "numeric"} onChange={(event) => { setValue(event.target.value); setError(null); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${inputId}-error` : undefined} />{error && <p id={`${inputId}-error`} role="alert" className="text-sm text-danger">{error}</p>}</div>
          <DialogFooter>{buttons}</DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  ) : (
    <AlertDialog open={Boolean(request)} onOpenChange={close}>
      <AlertDialogContent className="bg-white" onCloseAutoFocus={restoreFocus}>
        <AlertDialogHeader><AlertDialogTitle>작업을 확인해 주세요</AlertDialogTitle><AlertDialogDescription className="whitespace-pre-line text-ink-600">{request?.message}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>{buttons}</AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return {
    confirmOperation: async (message: string) => (await ask(message, false)) !== null,
    promptOperation: (message: string, defaultValue?: string) => ask(message, true, defaultValue),
    operationDialog: dialog,
  };
}
