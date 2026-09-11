import { ConnectionBanner } from "@/components/app";
import { KioskCartProvider } from "./cart-store";

export default function KioskLayout({ children }: { children: React.ReactNode }) {
  return <KioskCartProvider><ConnectionBanner />{children}</KioskCartProvider>;
}
