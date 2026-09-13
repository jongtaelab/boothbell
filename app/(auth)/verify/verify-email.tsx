"use client";

import { useActionState, useEffect, useState } from "react";
import { Banner, Button } from "@/components/ui";
import { requestVerificationAction, verifyEmailAction, logOutAction, type FormState } from "../actions";

export function VerifyEmail({ signedIn, next }: { signedIn: boolean; next: string }) {
  const [token, setToken] = useState("");
  useEffect(() => {
    const readLink = () => {
      const value = new URLSearchParams(window.location.hash.slice(1)).get("t") ?? "";
      if (value) {
        setToken(value);
        history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      }
    };
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, []);
  return <VerificationForms key={token} token={token} signedIn={signedIn} next={next} />;
}

function VerificationForms({token,signedIn,next}:{token:string;signedIn:boolean;next:string}) {
  const [verifyState, verifyAction, verifying] = useActionState<FormState, FormData>(verifyEmailAction, {});
  const [requestState, requestAction, requesting] = useActionState<FormState, FormData>(requestVerificationAction, {});
  return <div className="mt-6 space-y-3 text-left">
    {verifyState.error && <Banner tone="danger">{verifyState.error}</Banner>}
    {requestState.done && <Banner tone="info">{requestState.done}</Banner>}
    {requestState.error && <Banner tone="danger">{requestState.error}</Banner>}
    {token && <form action={verifyAction}><input type="hidden" name="token" value={token} /><input type="hidden" name="next" value={next} /><Button type="submit" className="w-full" disabled={requesting} loading={verifying} loadingText="확인 중">이메일 인증 완료하기</Button></form>}
    {signedIn ? <form action={requestAction}><input type="hidden" name="next" value={next} /><Button type="submit" variant={token ? "outline" : "primary"} className="w-full" disabled={verifying} loading={requesting} loadingText="요청 중">{token ? "새 인증 메일 보내기" : "인증 메일 보내기"}</Button></form> : <a className="block p-3 text-center font-semibold text-brand-700" href={`/login?next=${encodeURIComponent(next)}`}>로그인하고 새 인증 메일 받기</a>}
    {signedIn && <form action={logOutAction}><Button type="submit" variant="ghost" className="w-full" disabled={requesting || verifying}>로그아웃 · 다른 계정 사용</Button></form>}
  </div>;
}
