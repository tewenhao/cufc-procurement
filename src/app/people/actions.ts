"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkRole, type ActionState } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/site-origin";

const roleSchema = z.enum(["armourer", "treasurer", "member"]);

const addSchema = z.object({
  email: z.email("Enter a valid email address."),
  full_name: z.string().trim().min(1, "Enter their name."),
  role: roleSchema,
});

// Creates the account so the person can sign in with a code. No invite
// email is sent; tell them to open the app and enter their email.
export async function addPerson(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["armourer", "treasurer"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = addSchema.safeParse({
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    full_name: formData.get("full_name") ?? "",
    role: formData.get("role") ?? "member",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, full_name, role } = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name },
  });
  if (error || !data.user) {
    return {
      error: /already|registered|exists/i.test(error?.message ?? "")
        ? "That email is already on the list."
        : "Couldn't add them. Try again.",
    };
  }

  // Set the role as the signed-in officer, so the audit log shows who did it.
  if (role !== "member") {
    const supabase = await createClient();
    const { error: roleError } = await supabase
      .from("profiles")
      .update({ role })
      .eq("id", data.user.id);
    if (roleError) {
      revalidatePath("/people");
      return { error: `Added ${full_name}, but couldn't set their role. Set it below.` };
    }
  }

  revalidatePath("/people");
  return { ok: `Added ${full_name}. They can now sign in with ${email}.` };
}

export async function setRole(userId: string, role: string): Promise<ActionState> {
  const auth = await checkRole(["armourer", "treasurer"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = roleSchema.safeParse(role);
  if (!parsed.success) return { error: "Unknown role." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ role: parsed.data })
    .eq("id", userId);
  if (error) return { error: "Couldn't change the role." };

  revalidatePath("/people");
  return { ok: "Role updated." };
}

const detailsSchema = z.object({
  full_name: z.string().trim().min(1, "Enter a name."),
  delivery_name: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v)),
});

// Anyone can update their own name and the name printed on deliveries.
export async function updateMyDetails(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const auth = await checkRole(["armourer", "treasurer", "member"]);
  if ("error" in auth) return { error: auth.error };

  const parsed = detailsSchema.safeParse({
    full_name: formData.get("full_name") ?? "",
    delivery_name: formData.get("delivery_name") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update(parsed.data)
    .eq("id", auth.profile.id);
  if (error) return { error: "Couldn't save your details." };

  revalidatePath("/people");
  revalidatePath("/");
  return { ok: "Saved." };
}

export type SignInLinkState =
  | undefined
  | { error: string }
  | { link: string; code: string; email: string; name: string };

// A one-time sign-in link and code for someone else, to send them on
// WhatsApp when sign-in emails aren't getting through. The database decides
// who may create one (never an armourer for a treasurer) and logs it.
export async function createSignInLink(
  userId: string,
  name: string,
): Promise<SignInLinkState> {
  const auth = await checkRole(["armourer", "treasurer"]);
  if ("error" in auth) return { error: auth.error };
  if (!z.uuid().safeParse(userId).success) return { error: "Unknown person." };

  const supabase = await createClient();
  const { data: email, error: denied } = await supabase.rpc("authorise_sign_in_link", {
    p_target: userId,
  });
  if (denied || typeof email !== "string") {
    return { error: denied?.message ?? "You can't create a sign-in link for this person." };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties) return { error: "Couldn't create the link. Try again." };

  const link = `${await siteOrigin()}/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`;
  return { link, code: data.properties.email_otp, email, name };
}
