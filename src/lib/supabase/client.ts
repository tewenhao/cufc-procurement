import { createBrowserClient } from "@supabase/ssr";

// Browser client, signed in as the current user (row-level security and
// storage policies apply). Used only to upload receipts straight to storage,
// which keeps large phone photos off the server's request size limit.
export function createBrowserSupabase() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
