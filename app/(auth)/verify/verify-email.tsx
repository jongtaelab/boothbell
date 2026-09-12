"use client";

import { useActionState, useEffect, useState } from "react";
import { Banner, Button } from "@/components/ui";
import { requestVerificationAction, verifyEmailAction, type FormState } from "../actions";

export function VerifyEmail() {
  const [token, setToken] = useState("");
  const [verifyState, verifyAction, verifying] = useActionState<FormState, FormData>(verifyEmailAction, {});
  const [requestState, requestAction, requesting] = useActionState<FormState, FormData>(requestVerificationAction, {});
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("t") ?? "";
    setToken(value);
    if (value) history.replaceState(null, "", window.location.pathname);
  }, []);
  return <div className="mt-6 space-y-3 text-left">
    {verifyState.error && <Banner tone="danger">{verifyState.error}</Banner>}
    {requestState.done && <Banner tone="info">{requestState.done}</Banner>}
    {token ? <form action={verifyAction}><input type="hidden" name="token" value={token} /><Button type="submit" className="w-full" loading={verifying} loadingText="확인 중">이메일 인증 완료하기</Button></form> : <form action={requestAction}><Button type="submit" className="w-full" loading={requesting} loadingText="요청 중">인증 메일 보내기</Button></form>}
  </div>;
}
