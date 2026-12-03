"use server";

import { z } from "zod";
import { checkRole, type ActionState } from "@/lib/auth";
import { pushConfigured, pushTo } from "@/lib/push/send";
import { createClient } from "@/lib/supabase/server";

const ALL = ["armourer", "treasurer", "member"] as const;

const subscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
});

// Saves this device so notifications reach it. Also called whenever Home
// opens on a subscribed device, so a device that switched accounts follows
// whoever is signed in now.
export async function saveSubscription(input: unknown): Promise<ActionState> {
  const auth = await checkRole([...ALL]);
  if ("error" in auth) return { error: auth.error };
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return { error: "This device gave an invalid subscription. Try again." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
  });
  if (error) return { error: "Couldn't turn notifications on. Try again." };
  return { ok: "Notifications are on." };
}

export async function removeSubscription(endpoint: string): Promise<ActionState> {
  const auth = await checkRole([...ALL]);
  if ("error" in auth) return { error: auth.error };
  const supabase = await createClient();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return { ok: "Notifications are off for this device." };
}

export async function sendTestNotification(): Promise<ActionState> {
  const auth = await checkRole([...ALL]);
  if ("error" in auth) return { error: auth.error };
  if (!pushConfigured()) return { error: "Notifications aren't set up yet." };
  const reached = await pushTo([auth.profile.id], {
    title: "Test notification",
    body: "Notifications work on this device.",
    url: "/",
    tag: "test",
  });
  return reached > 0
    ? { ok: "Sent. It should appear in a few seconds." }
    : { error: "Couldn't reach this device. Turn notifications off and on again." };
}
