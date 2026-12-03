import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Profile, RequestStatus } from "@/lib/types";

// What each role should act on first.
const NEEDS: Record<Profile["role"], { statuses: RequestStatus[]; label: string }> = {
  armourer: {
    statuses: ["suggested", "shortlisted", "approved", "rejected"],
    label: "waiting for you to triage, pick, buy or revise",
  },
  treasurer: { statuses: ["awaiting_approval"], label: "waiting for your approval" },
  member: { statuses: [], label: "" },
};

export default async function HomePage() {
  const profile = await requireProfile();
  const officer = profile.role === "armourer" || profile.role === "treasurer";
  const needs = NEEDS[profile.role];

  let waiting = 0;
  if (needs.statuses.length) {
    const supabase = await createClient();
    const { count } = await supabase
      .from("requests")
      .select("id", { count: "exact", head: true })
      .in("status", needs.statuses);
    waiting = count ?? 0;
  }

  const tiles = [
    {
      href: "/requests",
      title: "Requests",
      body:
        waiting > 0
          ? `${waiting} ${needs.label}.`
          : profile.role === "armourer"
            ? "Ask for kit and pick from researched options."
            : "Suggest kit the club needs and see what's been ordered.",
      highlight: waiting > 0,
      show: true,
    },
    {
      href: "/suppliers",
      title: "Suppliers",
      body: "Who we buy from. Starred suppliers are searched first.",
      highlight: false,
      show: true,
    },
    {
      href: "/people",
      title: "People",
      body: "Add club members and set who is armourer or treasurer.",
      highlight: false,
      show: officer,
    },
    {
      href: "/activity",
      title: "Activity",
      body: "The audit log of every change, with a tamper check.",
      highlight: false,
      show: officer,
    },
  ];

  return (
    <AppShell profile={profile} title={`Hi ${profile.full_name}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        {tiles
          .filter((t) => t.show)
          .map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`card block hover:border-brand-600 ${t.highlight ? "border-brand-600/40 ring-1 ring-brand-100" : ""}`}
            >
              <h2 className="font-medium">{t.title}</h2>
              <p className={`mt-1 text-sm ${t.highlight ? "font-medium text-brand-700" : "text-neutral-600"}`}>
                {t.body}
              </p>
            </Link>
          ))}
      </div>
    </AppShell>
  );
}
