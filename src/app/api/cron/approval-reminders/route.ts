import { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/push/notify";

// Called once a day by Vercel Cron (vercel.json). Reminds the treasurer of
// every request that has waited over a day for approval. Vercel sends
// CRON_SECRET as a bearer token; anything else is refused.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorised", { status: 401 });
  }

  const db = createAdminClient();
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  // A request waiting for approval doesn't change, so updated_at is when
  // it was sent.
  const { data, error } = await db
    .from("requests")
    .select("id")
    .eq("status", "awaiting_approval")
    .lt("updated_at", dayAgo);
  if (error) return new Response("Couldn't read requests", { status: 500 });

  for (const r of data ?? []) await notify("reminder", r.id, null);
  return Response.json({ reminded: data?.length ?? 0 });
}
