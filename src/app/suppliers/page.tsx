import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Supplier } from "@/lib/types";
import { FavouriteButton } from "./favourite-button";

export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage({ searchParams }: PageProps<"/suppliers">) {
  const profile = await requireProfile();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const showArchived = params.archived === "1";
  const canEdit = profile.role === "armourer";

  const supabase = await createClient();
  let query = supabase
    .from("suppliers")
    .select("*")
    .order("is_favourite", { ascending: false })
    .order("name");
  if (!showArchived) query = query.eq("archived", false);
  const { data, error } = await query;
  // The list is small, so search in memory rather than building a filter
  // string from user input.
  const needle = q.toLowerCase();
  const suppliers = ((data ?? []) as Supplier[]).filter(
    (s) =>
      !needle ||
      [s.name, s.notes ?? "", s.categories.join(" ")].some((f) =>
        f.toLowerCase().includes(needle),
      ),
  );

  return (
    <AppShell
      profile={profile}
      title="Suppliers"
      action={
        canEdit ? (
          <Link href="/suppliers/new" className="btn-primary">
            Add supplier
          </Link>
        ) : undefined
      }
    >
      <form className="mb-4 flex gap-2" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search by name, notes or category"
          className="input"
          aria-label="Search suppliers"
        />
        <button className="btn-secondary">Search</button>
      </form>

      {error && <p className="mb-4 text-sm text-red-700">Couldn&apos;t load suppliers.</p>}

      {suppliers.length === 0 ? (
        <p className="card text-sm text-neutral-600">
          {q ? `No suppliers match “${q}”.` : "No suppliers yet."}
        </p>
      ) : (
        <ul className="space-y-2">
          {suppliers.map((s) => (
            <li key={s.id} className="card flex items-start gap-3">
              <FavouriteButton id={s.id} name={s.name} favourite={s.is_favourite} canEdit={canEdit} />
              <div className="min-w-0 flex-1">
                <Link href={`/suppliers/${s.id}`} className="font-medium hover:underline">
                  {s.name}
                </Link>
                {s.archived && (
                  <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-600">
                    Archived
                  </span>
                )}
                <p className="truncate text-sm text-neutral-600">
                  {[s.region, s.categories.join(", "), s.notes].filter(Boolean).join(" · ") ||
                    "No details yet"}
                </p>
              </div>
              {s.website && (
                <a
                  href={s.website}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-sm text-brand-600 hover:underline"
                >
                  Website
                </a>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-6 text-sm">
        <Link
          href={showArchived ? "/suppliers" : "/suppliers?archived=1"}
          className="text-neutral-500 hover:underline"
        >
          {showArchived ? "Hide archived suppliers" : "Show archived suppliers"}
        </Link>
      </p>
    </AppShell>
  );
}
