"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkRole, type ActionState } from "@/lib/auth";
import { notifyLater } from "@/lib/push/notify";
import { createClient } from "@/lib/supabase/server";

const purchaseSchema = z.object({
  amount: z.coerce
    .number({ message: "Enter the amount paid." })
    .positive("Enter the amount paid.")
    .max(10_000, "That amount looks too high. Check it."),
  payer_id: z.uuid("Choose who paid."),
  receipt_path: z.string().min(1, "Add a photo or PDF of the receipt."),
});

// After approval: an armourer records who paid, how much, and the receipt.
// The receipt is uploaded from the browser first (see purchase-form.tsx);
// this checks it is there before saving. The database requires all three
// before the order counts as paid.
export async function recordPurchase(
  requestId: string,
  input: { amount: string; payer_id: string; receipt_path: string },
): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!parsed.data.receipt_path.startsWith(`${requestId}/`)) return { error: "That receipt belongs to another request." };

  const supabase = await createClient();
  const { data: order } = await supabase
    .from("orders")
    .select("id, payment_status, delivery_status")
    .eq("request_id", requestId)
    .maybeSingle();
  if (!order) return { error: "This request has no chosen option." };
  if (order.payment_status === "reimbursed") return { error: "This has already been reimbursed." };

  const { error: missing } = await supabase.storage
    .from("receipts")
    .createSignedUrl(parsed.data.receipt_path, 60);
  if (missing) return { error: "The receipt didn't upload. Try again." };

  const { data: updated, error } = await supabase
    .from("orders")
    .update({
      payer_id: parsed.data.payer_id,
      amount_paid_gbp: Math.round(parsed.data.amount * 100) / 100,
      receipt_path: parsed.data.receipt_path,
      payment_status: "paid",
      // Correcting a purchase later must not undo "received".
      ...(order.delivery_status === "not_ordered" ? { delivery_status: "ordered" } : {}),
    })
    .eq("id", order.id)
    .select("id");
  if (error || !updated?.length) {
    return {
      error: error?.message.includes("after approval")
        ? "This hasn't been approved yet."
        : "Couldn't save the purchase. Try again.",
    };
  }

  // A correction to an existing purchase doesn't notify again.
  if (order.payment_status === "unpaid") notifyLater("paid", requestId, auth.profile.id);
  revalidatePath(`/requests/${requestId}`);
  revalidatePath("/requests");
  return { ok: "Purchase recorded. The treasurer can now repay it." };
}

// The treasurer has repaid whoever paid.
export async function markReimbursed(requestId: string): Promise<ActionState> {
  const auth = await checkRole(["treasurer"]);
  if ("error" in auth) return { error: auth.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .update({ payment_status: "reimbursed" })
    .eq("request_id", requestId)
    .eq("payment_status", "paid")
    .select("id");
  if (error || !data?.length) return { error: "Couldn't mark it repaid. Refresh and try again." };
  notifyLater("reimbursed", requestId, auth.profile.id);

  revalidatePath(`/requests/${requestId}`);
  revalidatePath("/requests");
  return { ok: "Marked as repaid." };
}

// The item has arrived.
export async function markReceived(requestId: string): Promise<ActionState> {
  const auth = await checkRole(["armourer", "treasurer"]);
  if ("error" in auth) return { error: auth.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("orders")
    .update({ delivery_status: "received" })
    .eq("request_id", requestId)
    .neq("delivery_status", "received")
    .select("id");
  if (error || !data?.length) {
    return {
      error: error?.message.includes("after approval")
        ? "This hasn't been approved yet."
        : "Couldn't mark it received. Refresh and try again.",
    };
  }

  notifyLater("received", requestId, auth.profile.id);
  revalidatePath(`/requests/${requestId}`);
  revalidatePath("/requests");
  return { ok: "Marked as received." };
}
