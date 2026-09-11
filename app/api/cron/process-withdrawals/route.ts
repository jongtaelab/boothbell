import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { processDueWithdrawals } from "@/lib/withdrawal";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req); if (!guard.ok) return guardResponse(guard);
  try { const completed = await processDueWithdrawals(); console.info(JSON.stringify({ job: "process-withdrawals", completed })); return Response.json({ ok: true, completed }); }
  catch (e) { console.error(JSON.stringify({ job: "process-withdrawals", error: e instanceof Error ? e.message : "unknown" })); return Response.json({ ok: false, completed: 0 }, { status: 500 }); }
}
