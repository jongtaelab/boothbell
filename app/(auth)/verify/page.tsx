/**
 * (없어진 화면) A4 이메일 인증 — 2026-09-16 D-092.
 *
 * 가입이 이메일 코드로 바뀌어 인증 안 된 계정이 생기지 않는다. 예전에 보낸 인증 메일의 링크(/verify#t=…)를
 * 누른 사람이 404 를 보지 않게 로그인 화면으로만 보낸다. 링크의 토큰(# 뒤)은 서버에 오지 않는다.
 */
import { redirect } from "next/navigation";

export default function Page() {
  redirect("/login");
}
