import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { BoothManager } from "./booth-manager";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "부스 상세" };

export default async function Page({params}:{params:Promise<{id:string}>}) {
  if (!await requireAdmin()) redirect("/admin/login");
  const {id}=await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  return <main className="mx-auto max-w-[1180px] px-4 py-8"><h1 className="mb-6 text-2xl font-bold">부스 상세 · 운영 지원</h1><BoothManager boothId={id}/></main>;
}
