import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS, type Profile } from "@/lib/types";
import { AddPersonForm, MyDetailsForm, RoleSelect } from "./forms";
import { SignInLinkButton } from "./sign-in-link";

export const metadata: Metadata = { title: "People" };

const ORDER: Record<Profile["role"], number> = { armourer: 0, treasurer: 1, member: 2 };

export default async function PeoplePage() {
  const profile = await requireRole(["armourer", "treasurer"]);

  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, delivery_name, created_at")
    .order("full_name");
  const people = ((data ?? []) as Profile[]).sort(
    (a, b) => ORDER[a.role] - ORDER[b.role],
  );

  return (
    <AppShell profile={profile} title="People">
      <div className="space-y-6">
        <section>
          <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {p.full_name}
                    {p.id === profile.id && <span className="text-neutral-500"> (you)</span>}
                  </p>
                  <p className="truncate text-sm text-neutral-600">{p.email}</p>
                  {p.id !== profile.id && (p.role !== "treasurer" || profile.role === "treasurer") && (
                    <SignInLinkButton userId={p.id} name={p.full_name} />
                  )}
                </div>
                {p.id === profile.id ? (
                  <span className="text-sm text-neutral-600">{ROLE_LABELS[p.role]}</span>
                ) : (
                  <RoleSelect userId={p.id} role={p.role} name={p.full_name} />
                )}
              </li>
            ))}
          </ul>
          <p className="hint mt-2">
            At handover, give the incoming armourer or treasurer their role here, then set
            yours to Member. If someone can&apos;t get a sign-in email, create a sign-in link
            and send it to them directly.
          </p>
        </section>
        <AddPersonForm />
        <MyDetailsForm fullName={profile.full_name} deliveryName={profile.delivery_name} />
      </div>
    </AppShell>
  );
}
