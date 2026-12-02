"use client";

import { useActionState, useMemo, useState } from "react";
import type { ActionState } from "@/lib/auth";
import { describeChanges, type ImportSummary } from "@/lib/price-list/summary";

type Item = { sku: string; order_code: string; name: string; section: string | null; unit_price: number; currency: string; url: string | null };

export function PriceList({
  items,
  listDate,
  sourceFile,
  importedAt,
  canImport,
  importAction,
  lastImport,
}: {
  items: Item[];
  listDate: string | null;
  sourceFile: string | null;
  importedAt: string | null;
  canImport: boolean;
  importAction: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  lastImport: { at: string; summary: ImportSummary } | null;
}) {
  const [state, action, pending] = useActionState(importAction, undefined);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return items
      .filter((i) => words.every((w) => `${i.sku} ${i.name} ${i.section ?? ""}`.toLowerCase().includes(w)))
      .slice(0, 30);
  }, [items, query]);
  const fmt = (n: number, c: string) => new Intl.NumberFormat("en-GB", { style: "currency", currency: c }).format(n);

  return (
    <section className="mt-8 space-y-3">
      <h2 className="font-medium">Price list</h2>
      {items.length > 0 ? (
        <p className="text-sm text-neutral-600">
          {items.length} products in {items[0].currency}
          {listDate ? `, dated ${new Date(listDate).toLocaleDateString("en-GB")}` : ""}
          {sourceFile ? ` from ${sourceFile}` : ""}
          {importedAt ? `, uploaded ${new Date(importedAt).toLocaleDateString("en-GB")}` : ""}. The research
          agent offers matching items from this list.
        </p>
      ) : (
        <p className="text-sm text-neutral-600">
          No price list yet. Upload the supplier&apos;s order form so research can include their prices.
        </p>
      )}

      {items.length > 0 && (
        <div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the price list, e.g. foil blade #5"
            aria-label="Search the price list"
            className="input"
          />
          {shown.length > 0 && (
            <ul className="mt-2 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white text-sm">
              {shown.map((i) => (
                <li key={i.sku} className="flex items-start justify-between gap-3 px-3 py-2">
                  <span>
                    {i.url ? (
                      <a href={i.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {i.name}
                      </a>
                    ) : (
                      i.name
                    )}
                    <span className="block text-xs text-neutral-500">
                      {i.sku}
                      {i.order_code !== i.sku && ` · code on the form: ${i.order_code}`}
                    </span>
                  </span>
                  <span className="shrink-0 font-medium">{fmt(i.unit_price, i.currency)}</span>
                </li>
              ))}
            </ul>
          )}
          {query && shown.length === 0 && <p className="hint mt-2">No matches.</p>}
        </div>
      )}

      {lastImport && !lastImport.summary.first && lastImport.summary.added !== undefined && <Changes {...lastImport} fmt={fmt} />}

      {canImport && (
        <form action={action} className="card space-y-3">
          <p className="text-sm font-medium">
            {items.length ? "Replace with a new price list" : "Upload a price list"}
          </p>
          <input name="file" type="file" accept=".xlsx" required className="block w-full text-sm" />
          <label className="block">
            <span className="label">Currency</span>
            <input
              name="currency"
              placeholder="Detected from the file (e.g. EUR)"
              maxLength={3}
              className="input mt-1 uppercase"
            />
          </label>
          {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
          {state?.ok && <p className="text-sm text-green-700">{state.ok}</p>}
          <button disabled={pending} className="btn-secondary">
            {pending ? "Importing…" : "Upload"}
          </button>
        </form>
      )}
    </section>
  );
}

function Changes({
  at,
  summary,
  fmt,
}: {
  at: string;
  summary: ImportSummary;
  fmt: (n: number, c: string) => string;
}) {
  const ex = summary.examples ?? {};
  const money = (v: unknown) => (typeof v === "number" || typeof v === "string" ? fmt(Number(v), summary.currency) : "");
  const groups: { title: string; count: number; lines: string[] }[] = [
    { title: "Price changes", count: summary.price_changed, lines: (ex.price_changed ?? []).map((e) => `${e.sku} ${e.name}: ${money(e.from)} → ${money(e.to)}`) },
    { title: "Added", count: summary.added, lines: (ex.added ?? []).map((e) => `${e.sku} ${e.name}, ${money(e.price)}`) },
    { title: "Removed", count: summary.removed, lines: (ex.removed ?? []).map((e) => `${e.sku} ${e.name}`) },
    { title: "Renamed", count: summary.renamed, lines: (ex.renamed ?? []).map((e) => `${e.sku}: “${e.from}” → “${e.to}”`) },
    { title: "Shared codes given a clearer SKU", count: summary.recoded, lines: (ex.recoded ?? []).map((e) => `${e.from} → ${e.to}`) },
  ].filter((g) => g.count > 0);

  return (
    <details className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm">
      <summary className="cursor-pointer">
        Changes in the last upload ({new Date(at).toLocaleDateString("en-GB")}):{" "}
        {describeChanges(summary).replace(/^Since the last upload: /, "")}
      </summary>
      {groups.map((g) => (
        <div key={g.title} className="mt-2">
          <p className="font-medium">
            {g.title} ({g.count})
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-neutral-700">
            {g.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          {g.count > g.lines.length && <p className="hint">Showing the first {g.lines.length}.</p>}
        </div>
      ))}
    </details>
  );
}
