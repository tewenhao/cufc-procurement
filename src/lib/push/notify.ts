import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { planPush, type PushEvent } from "./messages";
import { pushConfigured, pushTo } from "./send";

// Sends the notification for one step of a request. Never throws: a
// failed notification must not undo or block the step itself.
export async function notify(event: PushEvent, requestId: string, actorId: string | null): Promise<void> {
  if (!pushConfigured()) return;
  try {
    const db = createAdminClient();
    const [{ data: r }, { data: people }] = await Promise.all([
      db
        .from("requests")
        .select("id, item, kind, status, requester_id, status_note, orders(submitted_by, payer_id, amount_paid_gbp)")
        .eq("id", requestId)
        .maybeSingle(),
      db.from("profiles").select("id, full_name, role"),
    ]);
    if (!r) return;
    // Research can end in an error rather than a shortlist.
    if (event === "shortlisted" && r.status !== "shortlisted") return;

    const embedded = r.orders as unknown;
    const order = (Array.isArray(embedded) ? embedded[0] : embedded) as
      | { submitted_by: string; payer_id: string | null; amount_paid_gbp: number | null }
      | null;
    const all = people ?? [];
    const name = (id: string | null | undefined) => all.find((p) => p.id === id)?.full_name ?? null;

    const { to, message } = planPush(event, {
      requestId: r.id,
      item: r.item,
      kind: r.kind,
      requesterId: r.requester_id,
      submittedBy: order?.submitted_by ?? null,
      payerId: order?.payer_id ?? null,
      payerName: name(order?.payer_id),
      amountGbp: order?.amount_paid_gbp != null ? Number(order.amount_paid_gbp) : null,
      note: r.status_note,
      actorId,
      actorName: name(actorId),
      armourers: all.filter((p) => p.role === "armourer").map((p) => p.id),
      treasurers: all.filter((p) => p.role === "treasurer").map((p) => p.id),
    });
    await pushTo(to, message);
  } catch (e) {
    console.error("Notification failed", e instanceof Error ? e.message : e);
  }
}

// For server actions: sends after the response, so it never slows a tap.
export function notifyLater(event: PushEvent, requestId: string, actorId: string | null): void {
  after(() => notify(event, requestId, actorId));
}
