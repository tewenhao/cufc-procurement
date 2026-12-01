"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

export type LoginState =
  | { step: "email"; error?: string }
  | { step: "code"; email: string; error?: string };

const emailSchema = z.email("Enter a valid email address.");
const codeSchema = z
  .string()
  .trim()
  .regex(/^\d{6,10}$/, "Enter the code from the email.");

// One action for both steps. The form posts `intent` to say which.
export async function loginAction(
  prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const intent = String(formData.get("intent") ?? "");
  if (intent === "reset") return { step: "email" };
  if (intent === "verify" && prev.step === "code") return verifyCode(prev, formData);
  return sendCode(formData);
}

async function sendCode(formData: FormData): Promise<LoginState> {
  const parsed = emailSchema.safeParse(
    String(formData.get("email") ?? "").trim().toLowerCase(),
  );
  if (!parsed.success) {
    return { step: "email", error: parsed.error.issues[0].message };
  }
  const email = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      // Only people an armourer or the treasurer has added can sign in.
      shouldCreateUser: false,
      emailRedirectTo: `${env.siteUrl()}/auth/confirm`,
    },
  });

  if (error) {
    const notAdded = /signups not allowed|not found|not allowed/i.test(error.message);
    return {
      step: "email",
      error: notAdded
        ? "That email hasn't been added yet. Ask an armourer or the treasurer to add you."
        : "Couldn't send the email. Wait a minute and try again.",
    };
  }
  return { step: "code", email };
}

async function verifyCode(
  prev: Extract<LoginState, { step: "code" }>,
  formData: FormData,
): Promise<LoginState> {
  const parsed = codeSchema.safeParse(String(formData.get("code") ?? ""));
  if (!parsed.success) {
    return { ...prev, error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email: prev.email,
    token: parsed.data,
    type: "email",
  });
  if (error) {
    return { ...prev, error: "That code didn't work. Check it, or go back and send a new one." };
  }
  redirect("/");
}
