/** 접속 문자열에서 비밀번호를 빼고 대상만 사람이 읽을 수 있게 — 스크립트 출력·확인 문구에 쓴다 */
export function describeDbTarget(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "알 수 없는 주소";
  }
  const direct = url.hostname.match(/^db\.([a-z0-9]{20})\.supabase\.co$/);
  if (direct) return `Supabase ${direct[1]}`;
  const pooled = decodeURIComponent(url.username).match(/\.([a-z0-9]{20})$/);
  if (pooled && url.hostname.endsWith(".pooler.supabase.com")) return `Supabase ${pooled[1]} (풀러)`;
  return `${url.hostname}:${url.port || "5432"}/${url.pathname.replace(/^\//, "")}`;
}
