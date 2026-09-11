/** B1의 정식 경로는 /app이다. 옛 목업·딥링크는 안전하게 정본으로 보낸다. */
import { redirect } from "next/navigation";

export default function Page() {
  redirect("/app");
}
