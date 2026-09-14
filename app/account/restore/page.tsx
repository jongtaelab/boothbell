import { RestoreForm } from "./restore-form";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "계정 복구" };

export default function RestorePage() { return <main className="mx-auto max-w-md p-6"><h1 className="text-2xl font-bold">계정 복구</h1><p className="mt-3 text-sm text-ink-500">탈퇴 요청 후 7일 안에만 복구할 수 있습니다. 복구 후 다시 로그인해 주세요.</p><RestoreForm /></main>; }
