"use client";

import { useEffect, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";

export function ConnectionBanner() {
  const [online, setOnline] = useState(true);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    setOnline(navigator.onLine);
    const off = () => { setOnline(false); setRestored(false); };
    const on = () => {
      setOnline(true);
      setRestored(true);
      window.setTimeout(() => setRestored(false), 2000);
    };
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);

  if (online && !restored) return null;
  return (
    <div role="status" className={cnState(online)}>
      {online ? <Wifi size={17} aria-hidden /> : <WifiOff size={17} aria-hidden />}
      {online ? "연결됨" : "인터넷 연결을 확인해 주세요"}
    </div>
  );
}

function cnState(online: boolean) {
  return [
    "sticky top-0 z-[60] flex min-h-10 items-center justify-center gap-2 border-b px-4 text-sm font-semibold",
    online ? "border-brand-200 bg-brand-50 text-brand-700" : "border-danger-line bg-danger-bg text-danger",
  ].join(" ");
}
