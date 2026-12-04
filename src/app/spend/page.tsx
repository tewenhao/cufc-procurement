import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { gbp } from "@/components/status-badge";
import { requireRole } from "@/lib/auth";
import { currentTermId, groupByTerm, ukDay, type Purchase } from "@/lib/spend";
import { createClient } from "@/lib/supabase/server";
import type { Term } from "@/lib/types";
import { ActionButton } from "../requests/[id]/controls";
import { removeTerm } from "./actions";
import { TermForm } from "./term-form";

export const metadata: Metadata = { title: "Spend" };

const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
const rangeFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const range = (t: Term) => `${rangeFmt.format(new Date(t.starts_on))} to ${rangeFmt.format(new Date(t.ends_on))}`;

type OrderRow = {
  id: string;
  request_id: string;
  quantity: number;
  amount_paid_gbp: number | null;
  paid_at: string | null;
  payment_status: string;
  payer_id: string | null;
  requests: { item: string } | { item: string }[] | null;
  listings: { supplier_name: string } | { supplier_name: string }[] | null;
};
const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export default async function SpendPage({ searchParams }: PageProps<"/spend">) {
  const profile = await requireRole(["armourer", "treasurer"]);
  const params = await searchParams;
  const supabase = await createClient();

  const [{ data: termRows }, { data: orderRows }, { data: people }] = await Promise.all([
    supabase.from("terms").select("id, name, starts_on, ends_on"),
    supabase
      .from("orders")
      .select(
        "id, request_id, quantity, amount_paid_gbp, paid_at, payment_status, payer_id, requests(item), listings(supplier_name)",
      )
      .in("payment_status", ["paid", "reimbursed"]),
    supabase.from("profiles").select("id, full_name"),
  ]);

  const terms = (termRows ?? []) as Term[];
  const names = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const purchases: Purchase[] = ((orderRows ?? []) as OrderRow[])
    .filter((o) => o.paid_at && o.amount_paid_gbp != null)
    .map((o) => ({
      orderId: o.id,
      requestId: o.request_id,
      item: one(o.requests)?.item ?? "Request",
      quantity: o.quantity,
      supplier: one(o.listings)?.supplier_name ?? "",
      amount: Number(o.amount_paid_gbp),
      paidAt: o.paid_at!,
      repaid: o.payment_status === "reimbursed",
      payer: o.payer_id ? (names.get(o.payer_id) ?? null) : null,
    }));

  const groups = groupByTerm(purchases, terms);
  const current = currentTermId(terms, ukDay(new Date()));
  const selectedKey = typeof params.term === "string" ? params.term : (current ?? "none");
  const selected = groups.find((g) => (g.term?.id ?? "none") === selectedKey) ?? groups[0];
  const owed = purchases.filter((p) => !p.repaid).reduce((s, p) => s + p.amount, 0);

  return (
    <AppShell profile={profile} title="Spend">
      {owed > 0 && (
        <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {gbp.format(owed)} still to repay across all terms.
        </p>
      )}

      {groups.length > 0 && (
        <nav className="mb-4 flex gap-1 overflow-x-auto pb-1" aria-label="Choose a term">
          {groups.map((g) => {
            const key = g.term?.id ?? "none";
            const active = g === selected;
            return (
              <Link
                key={key}
                href={`/spend?term=${key}`}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded-full px-3 py-1 text-sm ${
                  active ? "bg-brand-600 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200"
                }`}
              >
                {g.term?.name ?? "Not in a term"}
              </Link>
            );
          })}
        </nav>
      )}

      {selected ? (
        <section className="card">
          <h2 className="font-medium">{selected.term?.name ?? "Not in a term"}</h2>
          <p className="hint mt-0.5">
            {selected.term ? range(selected.term) : "Paid on dates no term covers. Add or widen a term to include them."}
          </p>
          <p className="mt-3 text-2xl font-semibold">{gbp.format(selected.total)}</p>
          <p className="text-sm text-neutral-600">
            spent on {selected.purchases.length} {selected.purchases.length === 1 ? "purchase" : "purchases"}
            {selected.toRepay > 0 && ` · ${gbp.format(selected.toRepay)} still to repay`}
          </p>

          {selected.purchases.length === 0 ? (
            <p className="mt-4 text-sm text-neutral-600">Nothing bought in this term yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-neutral-200 border-t border-neutral-200">
              {selected.purchases.map((p) => (
                <li key={p.orderId} className="py-3">
                  <Link href={`/requests/${p.requestId}`} className="block hover:underline">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium">
                        {p.item} <span className="font-normal text-neutral-500">× {p.quantity}</span>
                      </p>
                      <p className="shrink-0 text-sm font-medium">{gbp.format(p.amount)}</p>
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-600">
                      {[dayFmt.format(new Date(p.paidAt)), p.supplier, p.payer ? `paid by ${p.payer}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                      {" · "}
                      <span className={p.repaid ? "text-green-700" : "font-medium text-amber-700"}>
                        {p.repaid ? "Repaid" : "To repay"}
                      </span>
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <p className="card text-sm text-neutral-600">Add a term below to start tracking spend.</p>
      )}

      <section className="mt-8">
        <h2 className="font-medium">Terms</h2>
        <p className="hint mt-0.5">
          Each purchase counts towards the term it was paid in. Keep terms back to back so vacation purchases count
          too. There is no budget; the treasurer decides case by case.
        </p>
        <ul className="mt-3 space-y-2">
          {[...terms]
            .sort((a, b) => b.starts_on.localeCompare(a.starts_on))
            .map((t) => (
              <li key={t.id} className="card">
                <details>
                  <summary className="cursor-pointer list-none">
                    <span className="font-medium">{t.name}</span>{" "}
                    <span className="text-sm text-neutral-600">· {range(t)}</span>
                    <span className="ml-2 text-sm text-brand-700">Edit</span>
                  </summary>
                  <div className="mt-3 space-y-3">
                    <TermForm term={t} />
                    <ActionButton
                      action={removeTerm.bind(null, t.id)}
                      label="Remove term"
                      variant="ghost"
                      confirm="Remove this term? No spending is deleted."
                    />
                  </div>
                </details>
              </li>
            ))}
        </ul>
        <details className="card mt-3">
          <summary className="cursor-pointer list-none font-medium text-brand-700">Add a term</summary>
          <div className="mt-3">
            <TermForm />
          </div>
        </details>
      </section>
    </AppShell>
  );
}
