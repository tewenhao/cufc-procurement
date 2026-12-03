"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { checkRole, type ActionState } from "@/lib/auth";
import { notify, notifyLater } from "@/lib/push/notify";
import { runResearch } from "@/lib/research/agent";
import { createClient } from "@/lib/supabase/server";

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v));

const requestSchema = z.object({
  item: z.string().trim().min(1, "Say what you need."),
  specs: optionalText,
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1.").max(1000),
  budget_gbp: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().min(0, "Budget can't be negative.").nullable()),
  needed_by: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.iso.date({ message: "Enter a valid date." }).nullable()),
  preferred_supplier_ids: z.array(z.uuid()),
  blocked_supplier_ids: z.array(z.uuid()),
});

// Runs after the response is sent. Without `fresh`, a recent identical
// search is reused instead of paying for a new one.
function scheduleResearch(requestId: string, fresh = false) {
  after(async () => {
    await runResearch(requestId, { fresh });
    await notify("shortlisted", requestId, null);
  });
}

function refresh(id?: string) {
  revalidatePath("/requests");
  revalidatePath("/");
  if (id) revalidatePath(`/requests/${id}`);
}

export async function createRequest(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["armourer", "treasurer", "member"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = requestSchema.safeParse({
    item: formData.get("item") ?? "",
    specs: formData.get("specs") ?? "",
    quantity: formData.get("quantity") ?? "1",
    budget_gbp: formData.get("budget_gbp") ?? "",
    needed_by: formData.get("needed_by") ?? "",
    preferred_supplier_ids: formData.getAll("preferred").map(String),
    blocked_supplier_ids: formData.getAll("blocked").map(String),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const overlap = parsed.data.preferred_supplier_ids.filter((id) =>
    parsed.data.blocked_supplier_ids.includes(id),
  );
  if (overlap.length) return { error: "A supplier can't be both preferred and avoided." };

  // The database sets kind and status from the person's role.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("requests")
    .insert({ ...parsed.data, requester_id: auth.profile.id })
    .select("id, status")
    .single();
  if (error || !data) return { error: "Couldn't save the request. Try again." };

  if (data.status === "researching") scheduleResearch(data.id);
  if (data.status === "suggested") notifyLater("suggested", data.id, auth.profile.id);
  refresh();
  redirect(`/requests/${data.id}`);
}

const FRESH_RESEARCH = () => ({
  research_started_at: new Date().toISOString(),
  research_finished_at: null,
  research_error: null,
});

async function setStatus(
  id: string,
  status: string,
  note?: string | null,
  extra: Record<string, unknown> = {},
): Promise<ActionState> {
  const supabase = await createClient();
  const update: Record<string, unknown> = { status, ...extra };
  if (note !== undefined) update.status_note = note;
  const { error } = await supabase.from("requests").update(update).eq("id", id);
  if (error) {
    return {
      error: error.message.startsWith("Cannot move")
        ? "That can't be done at this stage. Refresh the page."
        : error.message.includes("Pick an option")
          ? "Pick an option first."
          : "Couldn't update the request.",
    };
  }
  refresh(id);
  return { ok: "Updated." };
}

const noteSchema = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v === "" ? null : v));

export async function acceptSuggestion(id: string): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };
  const result = await setStatus(id, "researching", undefined, FRESH_RESEARCH());
  if (result?.ok) scheduleResearch(id);
  return result?.ok ? { ok: "Accepted. Research has started." } : result;
}

export async function declineSuggestion(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };
  return setStatus(id, "declined", noteSchema.parse(String(formData.get("note") ?? "")));
}

export async function cancelRequest(id: string): Promise<ActionState> {
  const auth = await checkRole(["armourer", "treasurer", "member"]);
  if ("error" in auth) return { error: auth.error };
  return setStatus(id, "cancelled");
}

// Starts research again: from a finished shortlist, or to retry a run that
// failed or stalled.
export async function rerunResearch(id: string): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };

  const supabase = await createClient();
  const { data } = await supabase.from("requests").select("status").eq("id", id).single();
  if (!data) return { error: "Request not found." };

  if (!["shortlisted", "researching", "rejected"].includes(data.status)) {
    return { error: "Research can't run at this stage." };
  }
  const result = await setStatus(id, "researching", undefined, FRESH_RESEARCH());
  if (!result?.ok) return result;
  scheduleResearch(id, true);
  refresh(id);
  return { ok: "Research has started again." };
}

const pickSchema = z.object({
  listing_id: z.uuid({ message: "Choose an option." }),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1.").max(1000),
});

// Records the chosen option and sends the request to the treasurer.
export async function pickOption(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = pickSchema.safeParse({
    listing_id: formData.get("listing_id") ?? "",
    quantity: formData.get("quantity") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: listing } = await supabase
    .from("listings")
    .select("id")
    .eq("id", parsed.data.listing_id)
    .eq("request_id", id)
    .maybeSingle();
  if (!listing) return { error: "That option isn't part of this request." };

  const { data: existing } = await supabase
    .from("orders")
    .select("id")
    .eq("request_id", id)
    .maybeSingle();

  const { error } = existing
    ? await supabase
        .from("orders")
        .update({ listing_id: parsed.data.listing_id, quantity: parsed.data.quantity })
        .eq("id", existing.id)
    : await supabase.from("orders").insert({
        request_id: id,
        listing_id: parsed.data.listing_id,
        quantity: parsed.data.quantity,
        submitted_by: auth.profile.id,
      });
  if (error) return { error: "Couldn't save your choice. Refresh and try again." };

  // A fresh send clears any earlier rejection note; the audit log keeps it.
  const result = await setStatus(id, "awaiting_approval", null);
  if (result?.ok) notifyLater("submitted", id, auth.profile.id);
  return result?.ok ? { ok: "Sent to the treasurer for approval." } : result;
}

export async function withdrawFromApproval(id: string): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };
  return setStatus(id, "shortlisted");
}

export async function approveRequest(id: string): Promise<ActionState> {
  const auth = await checkRole(["treasurer"]);
  if ("error" in auth) return { error: auth.error };
  const result = await setStatus(id, "approved");
  if (result?.ok) notifyLater("approved", id, auth.profile.id);
  return result?.ok ? { ok: "Approved." } : result;
}

export async function rejectRequest(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["treasurer"]);
  if ("error" in auth) return { error: auth.error };
  const note = noteSchema.parse(String(formData.get("note") ?? ""));
  if (!note) return { error: "Say why, so the armourer knows what to change." };
  const result = await setStatus(id, "rejected", note);
  if (result?.ok) notifyLater("rejected", id, auth.profile.id);
  return result;
}
