import "server-only";
import { headers } from "next/headers";
import { env } from "@/lib/env";

// The address the app was opened on, so sign-in links come back to the same
// place (live site or localhost). Supabase only redirects to allow-listed
// URLs, so a forged Host header can't send links elsewhere.
export async function siteOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return env.siteUrl();
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
