import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/auth";

export default async function HomePage() {
  const profile = await requireProfile();
  const officer = profile.role === "armourer" || profile.role === "treasurer";

  const tiles = [
    {
      href: "/suppliers",
      title: "Suppliers",
      body: "Who we buy from. Starred suppliers are searched first.",
      show: true,
    },
    {
      href: "/people",
      title: "People",
      body: "Add club members and set who is armourer or treasurer.",
      show: officer,
    },
    {
      href: "/activity",
      title: "Activity",
      body: "The audit log of every change, with a tamper check.",
      show: officer,
    },
  ];

  return (
    <AppShell profile={profile} title={`Hi ${profile.full_name.split(" ")[0]}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        {tiles
          .filter((t) => t.show)
          .map((t) => (
            <Link key={t.href} href={t.href} className="card block hover:border-brand-600">
              <h2 className="font-medium">{t.title}</h2>
              <p className="mt-1 text-sm text-neutral-600">{t.body}</p>
            </Link>
          ))}
        <div className="card border-dashed bg-neutral-50">
          <h2 className="font-medium text-neutral-500">Requests</h2>
          <p className="mt-1 text-sm text-neutral-500">
            Coming next: ask for kit, see researched options, get approval.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
