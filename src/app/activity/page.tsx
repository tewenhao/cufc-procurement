import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { AuditEvent, Profile } from "@/lib/types";
import { describeImport, type ImportSummary } from "@/lib/price-list/summary";

export const metadata: Metadata = { title: "Activity" };

const PAGE_SIZE = 100;

const TABLE_LABEL: Record<string, string> = {
  profiles: "person",
  suppliers: "supplier",
  terms: "term",
  requests: "request",
  listings: "option",
  enquiries: "enquiry",
  orders: "order",
};

const FIELD_LABEL: Record<string, string> = {
  listing_id: "chosen option",
  preferred_supplier_ids: "preferred suppliers",
  blocked_supplier_ids: "avoided suppliers",
  budget_gbp: "budget",
  is_favourite: "starred",
};

type Context = {
  requestItems: Map<string, string>;
  requestOf: Map<string, string>; // order, listing or enquiry id -> request id
  supplierNames: Map<string, string>;
  personNames: Map<string, string>;
};

// The request an event belongs to, if any.
function requestIdOf(e: AuditEvent, ctx: Context): string | null {
  if (e.entity_table === "requests") return e.entity_id;
  const row = (e.details.row ?? {}) as Record<string, unknown>;
  if (typeof row.request_id === "string") return row.request_id;
  return e.entity_id ? (ctx.requestOf.get(e.entity_id) ?? null) : null;
}

function describe(e: AuditEvent, ctx: Context): string {
  const thing = TABLE_LABEL[e.entity_table] ?? e.entity_table;
  const row = (e.details.row ?? {}) as Record<string, unknown>;
  const requestId = requestIdOf(e, ctx);
  const requestItem = requestId ? ctx.requestItems.get(requestId) : undefined;
  const ownName =
    (row.name ?? row.full_name ?? row.item ?? row.title) as string | undefined ??
    (e.entity_table === "suppliers" && e.entity_id ? ctx.supplierNames.get(e.entity_id) : undefined) ??
    (e.entity_table === "profiles" && e.entity_id ? ctx.personNames.get(e.entity_id) : undefined) ??
    (e.entity_table === "requests" ? requestItem : undefined);
  const suffix = ownName ? `: ${ownName}` : "";
  // For options, orders and enquiries, say which request they belong to.
  const forRequest =
    e.entity_table !== "requests" && requestItem ? ` for “${requestItem}”` : "";

  if (e.event_type === "test_data.removed") {
    return `Removed test data: “${requestItem ?? "a test request"}”. A usability test, not a real purchase.`;
  }
  if (e.event_type === "price_list.imported") {
    const d = e.details as unknown as ImportSummary;
    return `Uploaded price list${suffix}${d.file ? ` (${d.file})` : ""}. ${describeImport(d).replace(/^Imported /, "")}`;
  }
  if (e.event_type === "auth.sign_in_link_created") {
    return `Created a sign-in link for ${(e.details as { for?: string }).for ?? "someone"}`;
  }
  if (e.event_type.endsWith(".created")) return `Added ${thing}${suffix}${forRequest}`;
  if (e.event_type.endsWith(".deleted")) return `Removed ${thing}${suffix}${forRequest}`;
  if (e.event_type.includes(".status.")) {
    return `Moved ${thing}${suffix} to ${e.event_type.split(".status.")[1].replace(/_/g, " ")}`;
  }
  const orderChanges = (e.details.changes ?? {}) as Record<string, { to?: unknown }>;
  if (e.entity_table === "orders" && requestItem) {
    if (orderChanges.payment_status?.to === "paid") return `Recorded the purchase of “${requestItem}”`;
    if (orderChanges.payment_status?.to === "reimbursed") return `Marked “${requestItem}” repaid`;
    if (orderChanges.delivery_status?.to === "received") return `Marked “${requestItem}” received`;
    if (orderChanges.receipt_path || orderChanges.amount_paid_gbp) return `Corrected the purchase of “${requestItem}”`;
  }
  const roleChange = (e.details.changes as { role?: { to?: string } } | undefined)?.role;
  if (e.entity_table === "profiles" && roleChange?.to) {
    return `Made ${ownName ?? "someone"} ${roleChange.to === "armourer" ? "an armourer" : `a ${roleChange.to}`}`;
  }
  const changes = Object.keys((e.details.changes ?? {}) as object).map(
    (c) => FIELD_LABEL[c] ?? c.replace(/_ids?$/, "").replace(/_/g, " "),
  );
  return `Changed ${thing}${suffix}${forRequest} (${changes.join(", ")})`;
}

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/London",
});

export default async function ActivityPage() {
  const profile = await requireRole(["armourer", "treasurer"]);
  const supabase = await createClient();

  const [{ data: events }, { data: people }, { data: brokenAt, error: verifyError }, { data: testMarkers }] =
    await Promise.all([
      supabase
        .from("audit_events")
        .select("id, occurred_at, actor_id, actor_kind, event_type, entity_table, entity_id, details, hash")
        .order("id", { ascending: false })
        .limit(PAGE_SIZE),
      supabase.from("profiles").select("id, full_name"),
      supabase.rpc("verify_audit_chain"),
      // Test data that was removed: its earlier entries stay (the log is
      // append-only) and are labelled Test.
      supabase
        .from("audit_events")
        .select("entity_id, details")
        .eq("event_type", "test_data.removed"),
    ]);

  const names = new Map(
    ((people ?? []) as Pick<Profile, "id" | "full_name">[]).map((p) => [p.id, p.full_name]),
  );
  const list = (events ?? []) as AuditEvent[];

  // Look up the requests and suppliers these entries refer to, so each line
  // can name them.
  const idsFor = (table: string) =>
    [...new Set(list.filter((e) => e.entity_table === table && e.entity_id).map((e) => e.entity_id!))];
  const [orderRows, listingRows, enquiryRows, supplierRows, profileRows] = await Promise.all([
    lookup(supabase, "orders", "id, request_id", idsFor("orders")),
    lookup(supabase, "listings", "id, request_id", idsFor("listings")),
    lookup(supabase, "enquiries", "id, request_id", idsFor("enquiries")),
    lookup(supabase, "suppliers", "id, name", idsFor("suppliers")),
    lookup(supabase, "profiles", "id, full_name", idsFor("profiles")),
  ]);
  const requestOf = new Map<string, string>(
    [...orderRows, ...listingRows, ...enquiryRows].map((r) => [r.id, r.request_id as string]),
  );
  const testRequests = new Map<string, string>();
  for (const m of testMarkers ?? []) {
    const d = (m.details ?? {}) as { item?: string; order_id?: string; listing_ids?: string[] };
    if (!m.entity_id) continue;
    testRequests.set(m.entity_id, d.item ?? "test request");
    if (d.order_id) requestOf.set(d.order_id, m.entity_id);
    for (const l of d.listing_ids ?? []) requestOf.set(l, m.entity_id);
  }
  const ctx: Context = {
    requestOf,
    supplierNames: new Map(supplierRows.map((r) => [r.id, r.name as string])),
    personNames: new Map(profileRows.map((r) => [r.id, r.full_name as string])),
    requestItems: new Map(),
  };
  const requestIds = [...new Set(list.map((e) => requestIdOf(e, ctx)).filter(Boolean) as string[])];
  const requestRows = await lookup(supabase, "requests", "id, item", requestIds);
  for (const r of requestRows) ctx.requestItems.set(r.id, r.item as string);
  const liveRequests = new Set(requestRows.map((r) => r.id));
  for (const [id, item] of testRequests) if (!ctx.requestItems.has(id)) ctx.requestItems.set(id, item);

  return (
    <AppShell profile={profile} title="Activity">
      <div
        className={`mb-4 rounded-lg px-4 py-3 text-sm ${
          verifyError
            ? "bg-neutral-100 text-neutral-700"
            : brokenAt
              ? "bg-red-50 text-red-800"
              : "bg-green-50 text-green-800"
        }`}
      >
        {verifyError
          ? "Couldn't run the tamper check."
          : brokenAt
            ? `Tamper check failed at entry #${brokenAt}. Tell the treasurer.`
            : "Tamper check passed: every entry is intact."}
      </div>

      {list.length === 0 ? (
        <p className="card text-sm text-neutral-600">Nothing recorded yet.</p>
      ) : (
        <ol className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
          {list.map((e) => {
            const who =
              e.actor_kind === "agent"
                ? "Research agent"
                : e.actor_id
                  ? (names.get(e.actor_id) ?? "Unknown person")
                  : "System";
            const requestId = requestIdOf(e, ctx);
            const isTest = requestId !== null && testRequests.has(requestId);
            return (
              <li key={e.id} className="px-4 py-3">
                <p className="text-sm">
                  <span className="font-medium">{who}</span> ·{" "}
                  {isTest && (
                    <span className="mr-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                      Test
                    </span>
                  )}
                  {requestId && liveRequests.has(requestId) ? (
                    <Link href={`/requests/${requestId}`} className="hover:underline">
                      {describe(e, ctx)}
                    </Link>
                  ) : (
                    describe(e, ctx)
                  )}
                </p>
                <p className="mt-0.5 text-xs text-neutral-500">
                  #{e.id} · {timeFmt.format(new Date(e.occurred_at))} ·{" "}
                  <span className="font-mono">{e.hash.slice(0, 10)}</span>
                </p>
              </li>
            );
          })}
        </ol>
      )}
      <p className="hint mt-3">Showing the latest {PAGE_SIZE} entries.</p>
    </AppShell>
  );
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function lookup(
  supabase: Client,
  table: string,
  columns: string,
  ids: string[],
): Promise<({ id: string } & Record<string, unknown>)[]> {
  if (!ids.length) return [];
  const { data } = await supabase.from(table).select(columns).in("id", ids);
  return (data ?? []) as unknown as ({ id: string } & Record<string, unknown>)[];
}
