import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { StatusBadge, gbp } from "@/components/status-badge";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OPEN_STATUSES, type ProcurementRequest, type Profile, type RequestStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Requests" };

const VIEWS = { open: "Open", done: "Finished", all: "All" } as const;
type View = keyof typeof VIEWS;

// What each role should act on first.
const NEEDS_ME: Record<Profile["role"], RequestStatus[]> = {
  armourer: ["suggested", "shortlisted", "approved", "rejected"],
  treasurer: ["awaiting_approval"],
  member: [],
};

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export default async function RequestsPage({ searchParams }: PageProps<"/requests">) {
  const profile = await requireProfile();
  const params = await searchParams;
  const view: View = params.view === "done" || params.view === "all" ? params.view : "open";

  const supabase = await createClient();
  let query = supabase
    .from("requests")
    .select("id, kind, requester_id, item, quantity, budget_gbp, needed_by, status, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (view === "open") query = query.in("status", OPEN_STATUSES);
  if (view === "done") query = query.not("status", "in", `(${OPEN_STATUSES.join(",")})`);
  const [{ data }, { data: people }] = await Promise.all([
    query,
    supabase.from("profiles").select("id, full_name"),
  ]);
  const requests = (data ?? []) as ProcurementRequest[];
  const names = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const mine = NEEDS_ME[profile.role];
  const sorted = [...requests].sort(
    (a, b) => Number(mine.includes(b.status)) - Number(mine.includes(a.status)),
  );

  return (
    <AppShell
      profile={profile}
      title="Requests"
      action={
        <Link href="/requests/new" className="btn-primary">
          {profile.role === "armourer" ? "New request" : "Suggest an item"}
        </Link>
      }
    >
      <nav className="mb-4 flex gap-1" aria-label="Filter requests">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <Link
            key={v}
            href={v === "open" ? "/requests" : `/requests?view=${v}`}
            aria-current={v === view ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm ${
              v === view ? "bg-brand-600 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200"
            }`}
          >
            {VIEWS[v]}
          </Link>
        ))}
      </nav>

      {sorted.length === 0 ? (
        <p className="card text-sm text-neutral-600">
          {view === "open" ? "Nothing open right now." : "No requests here yet."}
        </p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((r) => (
            <li key={r.id}>
              <Link
                href={`/requests/${r.id}`}
                className={`card block hover:border-brand-600 ${
                  mine.includes(r.status) ? "border-brand-600/40 ring-1 ring-brand-100" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">
                    {r.item} <span className="font-normal text-neutral-500">× {r.quantity}</span>
                  </p>
                  <StatusBadge status={r.status} />
                </div>
                <p className="mt-1 text-sm text-neutral-600">
                  {[
                    names.get(r.requester_id),
                    dateFmt.format(new Date(r.created_at)),
                    r.budget_gbp != null ? `budget ${gbp.format(r.budget_gbp)}` : null,
                    r.needed_by ? `by ${dateFmt.format(new Date(r.needed_by))}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {mine.includes(r.status) && (
                  <p className="mt-1 text-xs font-medium text-brand-700">Needs you</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
