"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkRole, type ActionState } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const termSchema = z
  .object({
    name: z.string().trim().min(1, "Give the term a name.").max(40, "Keep the name short."),
    starts_on: z.iso.date({ message: "Enter a start date." }),
    ends_on: z.iso.date({ message: "Enter an end date." }),
  })
  .refine((t) => t.ends_on > t.starts_on, { message: "The end date must be after the start date." });

// Adds a term, or changes one when an id is given.
export async function saveTerm(id: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const auth = await checkRole(["armourer", "treasurer"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = termSchema.safeParse({
    name: formData.get("name") ?? "",
    starts_on: formData.get("starts_on") ?? "",
    ends_on: formData.get("ends_on") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("terms").update(parsed.data).eq("id", id)
    : await supabase.from("terms").insert(parsed.data);
  if (error) {
    return {
      error: error.message.includes("overlap")
        ? "Those dates overlap another term."
        : error.code === "23505"
          ? "There's already a term with that name."
          : "Couldn't save the term. Try again.",
    };
  }
  revalidatePath("/spend");
  revalidatePath("/");
  return { ok: id ? "Saved." : "Term added." };
}

// Removing a term deletes no spending: its purchases show under
// "Not in a term" until another term covers their dates.
export async function removeTerm(id: string): Promise<ActionState> {
  const auth = await checkRole(["armourer", "treasurer"]);
  if ("error" in auth) return { error: auth.error };
  const supabase = await createClient();
  const { error } = await supabase.from("terms").delete().eq("id", id);
  if (error) return { error: "Couldn't remove the term." };
  revalidatePath("/spend");
  revalidatePath("/");
  return { ok: "Removed." };
}
