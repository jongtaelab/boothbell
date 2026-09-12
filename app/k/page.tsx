import { redirect } from "next/navigation";
import { getKioskSession } from "@/lib/kiosk";
export default async function Page() {
  const session = await getKioskSession();
  redirect(
    !session
      ? "/k/pair"
      : session.mode === "display"
        ? "/k/display"
        : "/k/menu",
  );
}
