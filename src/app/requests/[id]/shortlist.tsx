"use client";

import { useActionState, useMemo, useState } from "react";
import { gbp } from "@/components/status-badge";
import type { ActionState } from "@/lib/auth";
import type { Listing } from "@/lib/types";

type Sort = "match" | "price";

const seenFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });

export function Shortlist({
  listings,
  favouriteSupplierIds,
  quantity,
  budget,
  canPick,
  chosenListingId,
  showReasoning,
  pickAction,
}: {
  listings: Listing[];
  favouriteSupplierIds: string[];
  quantity: number;
  budget: number | null;
  canPick: boolean;
  chosenListingId: string | null;
  // Armourers and the treasurer see the agent's evidence and price workings.
  showReasoning: boolean;
  pickAction: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const [sort, setSort] = useState<Sort>("match");
  const [region, setRegion] = useState<string>("all");
  // Out-of-stock options are hidden unless asked for. Unknown stock shows.
  const [showOutOfStock, setShowOutOfStock] = useState(false);
  const [starredOnly, setStarredOnly] = useState(false);
  const [qty, setQty] = useState(quantity);
  const [selected, setSelected] = useState<string | null>(chosenListingId);
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(pickAction, undefined);
  const chosen = listings.find((l) => l.id === selected) ?? null;
  const favourites = useMemo(() => new Set(favouriteSupplierIds), [favouriteSupplierIds]);

  const outOfStock = listings.filter((l) => l.in_stock === false).length;
  const regions = Array.from(new Set(listings.map((l) => l.region).filter(Boolean))) as string[];
  const shown = listings
    .filter((l) => region === "all" || l.region === region)
    .filter((l) => showOutOfStock || l.in_stock !== false || l.id === selected)
    .filter((l) => !starredOnly || (l.supplier_id !== null && favourites.has(l.supplier_id)))
    .sort((a, b) =>
      sort === "price"
        ? a.landed_unit_gbp - b.landed_unit_gbp
        : (b.match_score ?? 0) - (a.match_score ?? 0),
    );

  if (listings.length === 0) {
    return <p className="card text-sm text-neutral-600">The agent didn&apos;t find any suitable options.</p>;
  }

  return (
    <form action={formAction} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="input w-auto py-1">
            <option value="match">Best match</option>
            <option value="price">Lowest price</option>
          </select>
        </label>
        {regions.length > 1 && (
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            aria-label="Region"
            className="input w-auto py-1"
          >
            <option value="all">All regions</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        )}
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={showOutOfStock}
            onChange={(e) => setShowOutOfStock(e.target.checked)}
          />
          Show out of stock{outOfStock ? ` (${outOfStock})` : ""}
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={starredOnly} onChange={(e) => setStarredOnly(e.target.checked)} />
          Starred suppliers
        </label>
      </div>

      {shown.length === 0 && (
        <p className="text-sm text-neutral-600">
          {!showOutOfStock && outOfStock === listings.length
            ? "Every option is out of stock. Tick “Show out of stock” to see them."
            : "No options match these filters."}
        </p>
      )}

      <ul className="space-y-2">
        {shown.map((l) => {
          const total = l.landed_unit_gbp * qty;
          const overBudget = budget !== null && total > budget;
          return (
            <li key={l.id}>
              <label className={`card flex gap-3 ${canPick ? "cursor-pointer has-[:checked]:border-brand-600 has-[:checked]:ring-1 has-[:checked]:ring-brand-100" : ""}`}>
                {canPick && (
                  <input
                    type="radio"
                    name="listing_id"
                    value={l.id}
                    checked={l.id === selected}
                    onChange={() => {
                      setSelected(l.id);
                      setConfirming(false);
                    }}
                    className="mt-1 size-4 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">
                      {l.url ? (
                        <a href={l.url} target="_blank" rel="noreferrer" className="hover:underline">
                          {l.title}
                        </a>
                      ) : (
                        l.title
                      )}
                    </p>
                    {l.match_score !== null && (
                      <span className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-700">
                        {Math.round(l.match_score)}% match
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-neutral-600">
                    {l.supplier_name}
                    {l.supplier_id && favourites.has(l.supplier_id) && (
                      <span className="text-amber-500" aria-label="starred"> ★</span>
                    )}
                    {l.price_list_item_id && (
                      <span className="ml-1 rounded bg-brand-50 px-1.5 py-0.5 text-xs text-brand-700">
                        Price list
                      </span>
                    )}
                    {l.region ? ` · ${l.region}` : ""}
                    {l.in_stock === true ? " · In stock" : l.in_stock === false ? " · Out of stock" : ""}
                    {l.delivery_estimate ? ` · ${l.delivery_estimate}` : ""}
                    {l.source_listing_id && ` · seen ${seenFmt.format(new Date(l.seen_at))}`}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className="font-medium">{gbp.format(l.landed_unit_gbp)}</span> each delivered
                    {qty > 1 && (
                      <>
                        {" · "}
                        <span className={overBudget ? "font-medium text-red-700" : ""}>
                          {gbp.format(total)} for {qty}
                        </span>
                      </>
                    )}
                    {overBudget && <span className="text-red-700"> (over budget)</span>}
                  </p>
                  <p className="mt-1 text-sm text-neutral-700">{l.reason}</p>
                  {showReasoning && (
                    <details className="mt-1 text-xs text-neutral-500">
                      <summary className="cursor-pointer">
                        {l.price_list_item_id ? "Price breakdown and price list entry" : "Price breakdown and what the page said"}
                      </summary>
                      <p className="mt-1">
                        Listed at {l.unit_price} {l.currency} · shipping {gbp.format(l.shipping_gbp)} · tax{" "}
                        {gbp.format(l.tax_estimate_gbp)} (estimates)
                      </p>
                      {l.evidence && <p className="mt-1 italic">“{l.evidence}”</p>}
                    </details>
                  )}
                </div>
              </label>
            </li>
          );
        })}
      </ul>

      {canPick && (
        <div className="card flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="label">Quantity</span>
            <input
              name="quantity"
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
              className="input mt-1 w-24"
            />
          </label>
          {!confirming && (
            <button
              type="button"
              disabled={!chosen}
              onClick={() => setConfirming(true)}
              className="btn-primary"
            >
              Send for approval
            </button>
          )}
          {!chosen && <p className="hint w-full">Choose an option above first.</p>}
          {confirming && chosen && (
            <div className="w-full space-y-2 rounded-lg bg-neutral-50 p-3 text-sm">
              <p>
                Send <span className="font-medium">{chosen.title}</span> from {chosen.supplier_name},{" "}
                {qty} × {gbp.format(chosen.landed_unit_gbp)} ={" "}
                <span className="font-medium">{gbp.format(chosen.landed_unit_gbp * qty)}</span>, to the
                treasurer for approval?
              </p>
              <div className="flex gap-2">
                <button disabled={pending} className="btn-primary">
                  {pending ? "Sending…" : "Yes, send"}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className="btn-secondary">
                  Back
                </button>
              </div>
            </div>
          )}
          {state?.error && <p className="w-full text-sm text-red-700">{state.error}</p>}
        </div>
      )}
    </form>
  );
}
