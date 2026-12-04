import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { gbp } from "@/components/status-badge";
import { NotificationsCard } from "./notifications-card";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { currentTermId, ukDay } from "@/lib/spend";
import { needsMe, orderOf } from "@/lib/stage";
import { OPEN_STATUSES, type Profile, type RequestStatus } from "@/lib/types";

// What the Requests tile says when something is waiting on you.
const NEEDS_LABEL: Record<Profile["role"], string> = {
  armourer: "waiting for you to triage, pick, buy, receive or revise",
  treasurer: "waiting for you to approve or repay",
  member: "",
};

export default async function HomePage() {
  const profile = await requireProfile();
  const officer = profile.role === "armourer" || profile.role === "treasurer";
  let waiting = 0;
  let spendLine = "Spending per term, and what is still to repay.";
  if (officer) {
    const supabase = await createClient();
    const [{ data }, { data: terms }] = await Promise.all([
      supabase
        .from("requests")
        .select("status, orders(payment_status, delivery_status)")
        .in("status", OPEN_STATUSES),
      supabase.from("term_spend").select("term_id, name, starts_on, ends_on, spent_gbp"),
    ]);
    waiting = (data ?? []).filter((r) =>
      needsMe(profile.role, r.status as RequestStatus, orderOf(r.orders)),
    ).length;
    const rows = (terms ?? []).map((t) => ({ ...t, id: t.term_id as string }));
    const current = rows.find((t) => t.id === currentTermId(rows, ukDay(new Date())));
    if (current) spendLine = `${gbp.format(Number(current.spent_gbp))} spent in ${current.name}.`;
  }

  const tiles = [
    {
      href: "/requests",
      title: "Requests",
      body:
        waiting > 0
          ? `${waiting} ${NEEDS_LABEL[profile.role]}.`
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
      href: "/spend",
      title: "Spend",
      body: spendLine,
      highlight: false,
      show: officer,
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
        {process.env.VAPID_PUBLIC_KEY && <NotificationsCard publicKey={process.env.VAPID_PUBLIC_KEY} />}
      </div>
    </AppShell>
  );
}
