import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { StatusBadge, gbp } from "@/components/status-badge";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { approvedStep, isFinished, needsMe, orderOf, waitingOverADay } from "@/lib/stage";
import type { ProcurementRequest } from "@/lib/types";

export const metadata: Metadata = { title: "Requests" };

const VIEWS = { open: "Open", done: "Finished", all: "All" } as const;
type View = keyof typeof VIEWS;

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export default async function RequestsPage({ searchParams }: PageProps<"/requests">) {
  const profile = await requireProfile();
  const params = await searchParams;
  const view: View = params.view === "done" || params.view === "all" ? params.view : "open";

  const supabase = await createClient();
  const query = supabase
    .from("requests")
    .select(
      "id, kind, requester_id, item, quantity, budget_gbp, needed_by, status, created_at, updated_at, orders(payment_status, delivery_status)",
    )
    .order("created_at", { ascending: false })
    .limit(300);
  const [{ data }, { data: people }] = await Promise.all([
    query,
    supabase.from("profiles").select("id, full_name"),
  ]);
  // Approved requests stay open until bought, repaid and received.
  const requests = ((data ?? []) as (ProcurementRequest & { orders: unknown })[])
    .map((r) => ({ ...r, order: orderOf(r.orders) }))
    .filter((r) =>
      view === "all" ? true : view === "done" ? isFinished(r.status, r.order) : !isFinished(r.status, r.order),
    )
    .map((r) => ({ ...r, mine: needsMe(profile.role, r.status, r.order) }));
  const names = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const sorted = [...requests].sort((a, b) => Number(b.mine) - Number(a.mine));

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
                  r.mine ? "border-brand-600/40 ring-1 ring-brand-100" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">
                    {r.item} <span className="font-normal text-neutral-500">× {r.quantity}</span>
                  </p>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <StatusBadge status={r.status} />
                    {r.status === "approved" && approvedStep(r.order) && (
                      <span className="text-xs text-neutral-600">{approvedStep(r.order)}</span>
                    )}
                  </span>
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
                {r.mine && (
                  <p className="mt-1 text-xs font-medium text-brand-700">Needs you</p>
                )}
                {waitingOverADay(r.status, r.updated_at) && profile.role !== "member" && (
                  <p className="mt-1 text-xs font-medium text-amber-700">Waiting over a day for approval</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
