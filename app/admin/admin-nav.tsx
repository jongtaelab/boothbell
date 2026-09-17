import { requireAdmin } from "@/lib/admin";
import { AdminNavClient } from "./admin-nav-client";

export async function AdminNav() {
  if (!(await requireAdmin())) return null;
  const raw = process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "local";
  const environment = raw === "production" ? "운영" : raw === "preview" ? "미리보기" : "로컬";
  return <AdminNavClient environment={environment} />;
}
