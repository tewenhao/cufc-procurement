import Link from "next/link";
import type { ReactNode } from "react";
import { ROLE_LABELS, type Profile } from "@/lib/types";

type NavItem = { href: string; label: string; roles?: Profile["role"][] };

const NAV: NavItem[] = [
  { href: "/", label: "Home" },
  { href: "/requests", label: "Requests" },
  { href: "/suppliers", label: "Suppliers" },
  { href: "/spend", label: "Spend", roles: ["armourer", "treasurer"] },
  { href: "/people", label: "People", roles: ["armourer", "treasurer"] },
  { href: "/activity", label: "Activity", roles: ["armourer", "treasurer"] },
];

export function AppShell({
  profile,
  title,
  action,
  children,
}: {
  profile: Profile;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const items = NAV.filter((i) => !i.roles || i.roles.includes(profile.role));

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-neutral-200 bg-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link href="/" className="font-semibold text-brand-900">
            CUFC procurement
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <span className="hidden text-neutral-600 sm:inline">
              {profile.full_name} · {ROLE_LABELS[profile.role]}
            </span>
            <form action="/auth/signout" method="post">
              <button className="btn-ghost px-2 py-1">Sign out</button>
            </form>
          </div>
        </div>
        <nav className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-2 pb-2">
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              className="rounded-md px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-100"
            >
              {i.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">{title}</h1>
          {action}
        </div>
        {children}
      </main>
    </div>
  );
}
