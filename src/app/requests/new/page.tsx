import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RequestForm } from "./request-form";

export const metadata: Metadata = { title: "New request" };

// Research starts after the form is sent and can take a few minutes.
export const maxDuration = 300;

export default async function NewRequestPage() {
  const profile = await requireProfile();
  const isArmourer = profile.role === "armourer";

  const supabase = await createClient();
  const { data } = await supabase
    .from("suppliers")
    .select("id, name, is_favourite")
    .eq("archived", false)
    .order("is_favourite", { ascending: false })
    .order("name");

  return (
    <AppShell profile={profile} title={isArmourer ? "New request" : "Suggest an item"}>
      {!isArmourer && (
        <p className="mb-4 text-sm text-neutral-600">
          The armourers will look at your suggestion and decide whether to research it.
        </p>
      )}
      <RequestForm suppliers={data ?? []} isArmourer={isArmourer} />
    </AppShell>
  );
}
