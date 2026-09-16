import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { adminLogoutAction } from "./login/actions";

export async function AdminNav() { if (!await requireAdmin()) return null; return <header className="border-b border-ink-200 bg-white"><div className="mx-auto flex min-h-16 max-w-[1180px] items-center gap-4 px-4 sm:px-6"><Link href="/admin" className="font-black text-brand-800">부스벨 운영</Link><nav className="ml-auto flex items-center gap-1 text-sm font-semibold"><Link href="/admin" className="rounded-md px-3 py-2 hover:bg-ink-50">부스</Link><Link href="/admin/schools" className="rounded-md px-3 py-2 hover:bg-ink-50">학교</Link><Link href="/admin/audit" className="rounded-md px-3 py-2 hover:bg-ink-50">감사 로그</Link><Link href="/admin/security" className="rounded-md px-3 py-2 hover:bg-ink-50">보안 설정</Link><form action={adminLogoutAction}><button className="rounded-md px-3 py-2 text-ink-500 hover:bg-ink-50">로그아웃</button></form></nav></div></header>; }
