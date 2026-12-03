import "server-only";
import { sendNotification, setVapidDetails, WebPushError } from "web-push";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PushMessage } from "./messages";

let configured: boolean | null = null;

// Notifications are off until the VAPID keys are set (see README).
export function pushConfigured(): boolean {
  if (configured !== null) return configured;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    configured = false;
    return false;
  }
  const site = env.siteUrl();
  setVapidDetails(site.startsWith("https://") ? site : "https://cufc-procurement.vercel.app", publicKey, privateKey);
  configured = true;
  return true;
}

// Sends one message to every device these people turned notifications on
// for. Reads other people's subscriptions, so it uses the admin client.
// Returns how many devices it reached.
export async function pushTo(userIds: string[], message: PushMessage): Promise<number> {
  if (userIds.length === 0 || !pushConfigured()) return 0;
  const db = createAdminClient();
  const { data: subs } = await db
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .in("user_id", userIds);

  let reached = 0;
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(message),
          { TTL: 60 * 60 * 24 * 3 },
        );
        reached += 1;
      } catch (e) {
        // 404 and 410 mean the device turned notifications off or the
        // subscription expired.
        if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) {
          await db.from("push_subscriptions").delete().eq("id", s.id);
        } else {
          console.error("Push failed", e instanceof WebPushError ? e.statusCode : e);
        }
      }
    }),
  );
  return reached;
}
