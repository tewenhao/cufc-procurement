"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkRole, type ActionState } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { REGIONS } from "@/lib/types";

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v));

const supplierSchema = z.object({
  name: z.string().trim().min(1, "Give the supplier a name."),
  website: optionalText.pipe(
    z.url({ message: "Website should start with https://" }).nullable(),
  ),
  contact_email: optionalText.pipe(
    z.email({ message: "Contact email doesn't look right." }).nullable(),
  ),
  region: z
    .string()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.enum(REGIONS).nullable()),
  categories: z
    .string()
    .transform((v) =>
      v
        .split(",")
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean),
    ),
  bulk_terms: optionalText,
  delivery_notes: optionalText,
  notes: optionalText,
  is_favourite: z.boolean(),
});

function parse(formData: FormData) {
  return supplierSchema.safeParse({
    name: formData.get("name") ?? "",
    website: formData.get("website") ?? "",
    contact_email: formData.get("contact_email") ?? "",
    region: formData.get("region") ?? "",
    categories: formData.get("categories") ?? "",
    bulk_terms: formData.get("bulk_terms") ?? "",
    delivery_notes: formData.get("delivery_notes") ?? "",
    notes: formData.get("notes") ?? "",
    is_favourite: formData.get("is_favourite") === "on",
  });
}

function friendly(message: string) {
  if (/suppliers_name_key|duplicate key/i.test(message)) {
    return "A supplier with that name already exists.";
  }
  return "Couldn't save. Try again.";
}

export async function createSupplier(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = parse(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .insert({ ...parsed.data, added_via: "manual", created_by: auth.profile.id })
    .select("id")
    .single();
  if (error) return { error: friendly(error.message) };

  revalidatePath("/suppliers");
  redirect(`/suppliers/${data.id}`);
}

export async function updateSupplier(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = parse(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("suppliers").update(parsed.data).eq("id", id);
  if (error) return { error: friendly(error.message) };

  revalidatePath("/suppliers");
  revalidatePath(`/suppliers/${id}`);
  return { ok: "Saved." };
}

export async function setFavourite(id: string, favourite: boolean): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from("suppliers")
    .update({ is_favourite: favourite })
    .eq("id", id);
  if (error) return { error: "Couldn't update the favourite." };

  revalidatePath("/suppliers");
  return { ok: favourite ? "Starred." : "Unstarred." };
}

export async function setArchived(id: string, archived: boolean): Promise<ActionState> {
  const auth = await checkRole(["armourer"]);
  if ("error" in auth) return { error: auth.error };

  const supabase = await createClient();
  const { error } = await supabase.from("suppliers").update({ archived }).eq("id", id);
  if (error) return { error: "Couldn't update the supplier." };

  revalidatePath("/suppliers");
  revalidatePath(`/suppliers/${id}`);
  return { ok: archived ? "Archived." : "Restored." };
}
