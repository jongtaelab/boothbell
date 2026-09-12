import { checkCronAuth, guardResponse } from "@/lib/api/guard";
import { processNotifications } from "@/lib/notify/process";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const guard = checkCronAuth(req);
  if (!guard.ok) return guardResponse(guard);
  try {
    const result = await processNotifications();
    console.info(JSON.stringify({ job: "process-notifications", ...result }));
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error(JSON.stringify({ job: "process-notifications", error: error instanceof Error ? error.name : "unknown" }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
