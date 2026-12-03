import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { StatusBadge, gbp } from "@/components/status-badge";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Listing, Order, ProcurementRequest } from "@/lib/types";
import {
  acceptSuggestion,
  approveRequest,
  cancelRequest,
  declineSuggestion,
  pickOption,
  rejectRequest,
  rerunResearch,
  withdrawFromApproval,
} from "../actions";
import { ActionButton, AutoRefresh, NoteForm } from "./controls";
import { Shortlist } from "./shortlist";
import { AgentNote } from "./agent-note";
import { PurchaseForm } from "./purchase-form";
import { markReceived, markReimbursed } from "./purchase-actions";
import { DELIVERY_ADDRESS } from "@/lib/club";

export const metadata: Metadata = { title: "Request" };

// Accepting a suggestion or re-running research starts the agent, which can
// take a few minutes.
export const maxDuration = 300;

// After this long without a result, offer to retry.
const STALL_MINUTES = 6;

// Server-side check, run once per request for the page.
function researchStalled(request: ProcurementRequest): boolean {
  if (request.status !== "researching") return false;
  if (request.research_error !== null) return true;
  if (!request.research_started_at) {
    // Research was scheduled but never reported back.
    return Date.now() - new Date(request.updated_at).getTime() > 2 * 60_000;
  }
  const age = Date.now() - new Date(request.research_started_at).getTime();
  return age > STALL_MINUTES * 60_000;
}

// The latest research run's options (earlier runs stay in the audit log).
function shortlistRowsFor(listings: Listing[], since: string | null): Listing[] {
  const latest = since ? listings.filter((l) => l.found_at >= since) : listings;
  return latest.length ? latest : listings;
}

// True when two timestamps are more than a few seconds apart (an insert
// stamps both at once; approval stamps updated_at with approved_at).
function changedSince(later: string, earlier: string): boolean {
  return Math.abs(new Date(later).getTime() - new Date(earlier).getTime()) > 5_000;
}

function describeUsage(u: NonNullable<ProcurementRequest["research_usage"]>): string {
  const tokens = u.input_tokens + u.cache_read_tokens + u.cache_write_tokens;
  const cachedShare = tokens ? Math.round((u.cache_read_tokens / tokens) * 100) : 0;
  return `Research used ${u.web_searches} web searches, ${u.web_fetches} page reads and ${Math.round(
    (tokens + u.output_tokens) / 1000,
  )}k tokens (${cachedShare}% read from cache at a tenth of the price).`;
}

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/London",
});

export default async function RequestPage({ params }: PageProps<"/requests/[id]">) {
  const { id } = await params;
  const profile = await requireProfile();
  const supabase = await createClient();

  const { data } = await supabase.from("requests").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const request = data as ProcurementRequest;

  const [{ data: listingRows }, { data: orderRow }, { data: people }, { data: supplierRows }] =
    await Promise.all([
      supabase.from("listings").select("*").eq("request_id", id).order("found_at"),
      supabase.from("orders").select("*").eq("request_id", id).maybeSingle(),
      supabase.from("profiles").select("id, full_name, role"),
      supabase.from("suppliers").select("id, name, is_favourite"),
    ]);

  const names = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  const supplierNames = new Map((supplierRows ?? []).map((s) => [s.id as string, s.name as string]));
  const favouriteIds = (supplierRows ?? []).filter((s) => s.is_favourite).map((s) => s.id as string);
  const listings = (listingRows ?? []) as Listing[];
  const order = (orderRow ?? null) as Order | null;
  const chosen = order ? listings.find((l) => l.id === order.listing_id) ?? null : null;
  const payers = (people ?? [])
    .filter((p) => p.role === "armourer" || p.role === "treasurer")
    .map((p) => ({ id: p.id as string, name: p.full_name as string }));

  // Show the latest research run; earlier runs stay in the audit log.
  const since = request.research_started_at;
  const latest = since ? listings.filter((l) => l.found_at >= since) : listings;
  const shortlistRows = latest.length ? latest : listings;

  const isArmourer = profile.role === "armourer";
  const isTreasurer = profile.role === "treasurer";
  const isOfficer = isArmourer || isTreasurer;

  // Who decided, and when the choice last changed, from the audit log
  // (officers can read it). Approval stamps the order itself, so the
  // order's updated_at can't show earlier changes.
  let decision: { status: string; by: string | null; at: string } | null = null;
  let choiceChangedAt: string | null = null;
  if (isOfficer) {
    const [{ data: decisionRow }, { data: orderEvents }] = await Promise.all([
      supabase
        .from("audit_events")
        .select("event_type, actor_id, occurred_at")
        .eq("entity_table", "requests")
        .eq("entity_id", id)
        .in("event_type", ["requests.status.approved", "requests.status.rejected"])
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle(),
      order
        ? supabase
            .from("audit_events")
            .select("occurred_at, details")
            .eq("entity_table", "orders")
            .eq("entity_id", order.id)
            .eq("event_type", "orders.updated")
            .order("id", { ascending: false })
            .limit(20)
        : Promise.resolve({ data: [] as { occurred_at: string; details: unknown }[] }),
    ]);
    if (decisionRow) {
      decision = {
        status: (decisionRow.event_type as string).split(".").pop()!,
        by: decisionRow.actor_id as string | null,
        at: decisionRow.occurred_at as string,
      };
    }
    const change = (orderEvents ?? []).find((e) => {
      const changes = ((e.details as { changes?: object })?.changes ?? {}) as Record<string, unknown>;
      return "listing_id" in changes || "quantity" in changes;
    });
    choiceChangedAt = change ? (change.occurred_at as string) : null;
  }
  let receiptUrl: string | null = null;
  if (isOfficer && order?.receipt_path) {
    const { data: signed } = await supabase.storage.from("receipts").createSignedUrl(order.receipt_path, 600);
    receiptUrl = signed?.signedUrl ?? null;
  }
  const others = shortlistRowsFor(listings, request.research_started_at).filter((l) => l.id !== chosen?.id);
  const isRequester = request.requester_id === profile.id;
  const stalled = researchStalled(request);

  const id_ = request.id;

  return (
    <AppShell profile={profile} title={request.item}>
      <p className="-mt-3 mb-4 text-sm text-neutral-600">
        <Link href="/requests" className="hover:underline">
          Requests
        </Link>{" "}
        · {request.kind === "suggestion" ? "Suggested" : "Requested"} by{" "}
        {names.get(request.requester_id) ?? "someone"} on {timeFmt.format(new Date(request.created_at))}
      </p>

      <section className="card mb-4 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <StatusBadge status={request.status} />
          {request.needed_by && (
            <span className="text-sm text-neutral-600">
              Needed by {new Date(request.needed_by).toLocaleDateString("en-GB")}
            </span>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <dt className="text-neutral-500">Quantity</dt>
            <dd>{request.quantity}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">Budget</dt>
            <dd>{request.budget_gbp != null ? gbp.format(request.budget_gbp) : "Not set"}</dd>
          </div>
        </dl>
        {request.specs && <p className="whitespace-pre-line text-sm">{request.specs}</p>}
        {(request.preferred_supplier_ids.length > 0 || request.blocked_supplier_ids.length > 0) && (
          <p className="text-sm text-neutral-600">
            {request.preferred_supplier_ids.length > 0 &&
              `Prefer: ${request.preferred_supplier_ids.map((s) => supplierNames.get(s)).filter(Boolean).join(", ")}. `}
            {request.blocked_supplier_ids.length > 0 &&
              `Avoid: ${request.blocked_supplier_ids.map((s) => supplierNames.get(s)).filter(Boolean).join(", ")}.`}
          </p>
        )}
        {request.status_note && request.status !== "rejected" && (
          <p className="rounded-md bg-neutral-50 p-2 text-sm">
            <span className="font-medium">Note:</span> {request.status_note}
          </p>
        )}
      </section>

      {/* Suggestion triage */}
      {request.status === "suggested" && (
        <section className="mb-4 flex flex-wrap items-start gap-2">
          {isArmourer ? (
            <>
              <ActionButton
                action={acceptSuggestion.bind(null, id_)}
                label="Accept and research"
                pendingLabel="Starting…"
                variant="primary"
              />
              <NoteForm
                action={declineSuggestion.bind(null, id_)}
                label="Decline"
                placeholder="Reason (optional), e.g. we have spares"
              />
            </>
          ) : (
            <p className="text-sm text-neutral-600">Waiting for an armourer to look at this.</p>
          )}
          {isRequester && !isArmourer && (
            <ActionButton
              action={cancelRequest.bind(null, id_)}
              label="Withdraw suggestion"
              variant="ghost"
              confirm="Withdraw this suggestion?"
            />
          )}
        </section>
      )}

      {/* Research in progress */}
      {request.status === "researching" && (
        <section className="card mb-4 space-y-2">
          {stalled ? (
            <>
              <p className="text-sm text-red-800">
                {request.research_error ?? "Research is taking longer than expected."}
              </p>
              {isArmourer && (
                <ActionButton action={rerunResearch.bind(null, id_)} label="Try again" variant="primary" />
              )}
            </>
          ) : (
            <>
              <AutoRefresh />
              <p className="text-sm">
                <span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-sky-500" />
                Searching suppliers. This usually takes one to three minutes. You can leave this page.
              </p>
            </>
          )}
        </section>
      )}

      {/* Research outcome */}
      {request.research_summary && request.status !== "researching" && (
        <AgentNote text={request.research_summary} full={isArmourer || isTreasurer} />
      )}
      {(isArmourer || isTreasurer) && request.status !== "researching" && request.research_usage && (
        <details className="mb-3 text-xs text-neutral-500">
          <summary className="cursor-pointer">{describeUsage(request.research_usage)}</summary>
          {request.research_usage.queries?.length ? (
            <p className="mt-1">Searched for: {request.research_usage.queries.map((q) => `“${q}”`).join(", ")}</p>
          ) : null}
          {request.research_usage.pages?.length ? (
            <p className="mt-1 break-all">Pages read: {request.research_usage.pages.join(", ")}</p>
          ) : null}
        </details>
      )}
      {request.research_cached && request.research_reused_from && (
        <p className="mb-3 text-xs text-neutral-500">
          <Link href={`/requests/${request.research_reused_from}`} className="hover:underline">
            See the original search
          </Link>
        </p>
      )}

      {/* Options to pick from */}
      {request.status === "shortlisted" && (
        <section className="mb-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-medium">Options</h2>
            {isArmourer && (
              <ActionButton
                action={rerunResearch.bind(null, id_)}
                label="Search again"
                variant="ghost"
                confirm="Run the research again?"
              />
            )}
          </div>
          <Shortlist
            listings={shortlistRows}
            favouriteSupplierIds={favouriteIds}
            quantity={order?.quantity ?? request.quantity}
            budget={request.budget_gbp}
            canPick={isArmourer}
            chosenListingId={order?.listing_id ?? null}
            showReasoning={isArmourer || isTreasurer}
            pickAction={pickOption.bind(null, id_)}
          />
        </section>
      )}

      {/* Chosen option, during and after approval */}
      {chosen && order && ["awaiting_approval", "approved", "rejected"].includes(request.status) && (
        <section className="card mb-4 space-y-2">
          <h2 className="font-medium">Chosen option</h2>
          <p className="text-sm">
            {chosen.url ? (
              <a href={chosen.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                {chosen.title}
              </a>
            ) : (
              <span className="font-medium">{chosen.title}</span>
            )}{" "}
            from {chosen.supplier_name}
          </p>
          <p className="text-sm">
            {order.quantity} × {gbp.format(chosen.landed_unit_gbp)} ={" "}
            <span className="font-medium">{gbp.format(order.quantity * chosen.landed_unit_gbp)}</span>{" "}
            delivered (estimate)
          </p>
          <p className="text-sm text-neutral-700">{chosen.reason}</p>
          {isOfficer && (
            <details className="text-xs text-neutral-500">
              <summary className="cursor-pointer">
                {chosen.price_list_item_id ? "Price breakdown and price list entry" : "Price breakdown and what the page said"}
              </summary>
              <p className="mt-1">
                Listed at {chosen.unit_price} {chosen.currency} · shipping {gbp.format(chosen.shipping_gbp)} · tax{" "}
                {gbp.format(chosen.tax_estimate_gbp)} (estimates)
                {chosen.region ? ` · ${chosen.region}` : ""}
                {chosen.in_stock === true ? " · In stock" : chosen.in_stock === false ? " · Out of stock" : ""}
              </p>
              {chosen.evidence && <p className="mt-1 italic">“{chosen.evidence}”</p>}
            </details>
          )}
          {isOfficer && others.length > 0 && (
            <details className="text-xs text-neutral-600">
              <summary className="cursor-pointer">The other {others.length} options the agent found</summary>
              <ul className="mt-1 space-y-1">
                {[...others]
                  .sort((a, b) => a.landed_unit_gbp - b.landed_unit_gbp)
                  .map((l) => (
                    <li key={l.id}>
                      {l.url ? (
                        <a href={l.url} target="_blank" rel="noreferrer" className="hover:underline">
                          {l.title}
                        </a>
                      ) : (
                        l.title
                      )}{" "}
                      · {l.supplier_name}
                      {l.region ? ` · ${l.region}` : ""}
                      {l.in_stock === false ? " · out of stock" : ""} · {gbp.format(l.landed_unit_gbp)} each,{" "}
                      {gbp.format(l.landed_unit_gbp * order.quantity)} for {order.quantity}
                    </li>
                  ))}
              </ul>
            </details>
          )}
          <p className="text-xs text-neutral-500">
            First sent by {names.get(order.submitted_by) ?? "an armourer"} on{" "}
            {timeFmt.format(new Date(order.submitted_at))}
            {choiceChangedAt && changedSince(choiceChangedAt, order.submitted_at)
              ? ` · Last changed ${timeFmt.format(new Date(choiceChangedAt))}`
              : !isOfficer && changedSince(order.updated_at, order.submitted_at) && !order.approved_at
                ? ` · Last changed ${timeFmt.format(new Date(order.updated_at))}`
                : ""}
            {order.approved_by && order.approved_at
              ? ` · Approved by ${names.get(order.approved_by) ?? "the treasurer"} on ${timeFmt.format(new Date(order.approved_at))}`
              : ""}
          </p>

          {request.status === "awaiting_approval" && (
            <div className="flex flex-wrap items-start gap-2 pt-2">
              {isTreasurer && (
                <>
                  <ActionButton
                    action={approveRequest.bind(null, id_)}
                    label="Approve"
                    variant="primary"
                    confirm={`Approve ${gbp.format(order.quantity * chosen.landed_unit_gbp)}?`}
                  />
                  <NoteForm
                    action={rejectRequest.bind(null, id_)}
                    label="Reject"
                    placeholder="Reason, e.g. too expensive, try UNIC first"
                    required
                  />
                </>
              )}
              {isArmourer && (
                <ActionButton
                  action={withdrawFromApproval.bind(null, id_)}
                  label="Change choice"
                  variant="ghost"
                />
              )}
              {!isTreasurer && <p className="w-full text-sm text-neutral-600">Waiting for the treasurer.</p>}
            </div>
          )}

          {request.status === "rejected" && (
            <div className="space-y-2 pt-1">
              <p className="text-sm text-red-800">
                Rejected
                {decision?.status === "rejected"
                  ? ` by ${decision.by ? (names.get(decision.by) ?? "the treasurer") : "the treasurer"} on ${timeFmt.format(new Date(decision.at))}`
                  : ""}
                {request.status_note ? `: ${request.status_note}` : "."}
              </p>
              {isArmourer && (
                <div className="flex flex-wrap gap-2">
                  <ActionButton
                    action={withdrawFromApproval.bind(null, id_)}
                    label="Change choice"
                    variant="primary"
                  />
                  <ActionButton
                    action={rerunResearch.bind(null, id_)}
                    label="Search again"
                    variant="ghost"
                    confirm="Run the research again?"
                  />
                </div>
              )}
            </div>
          )}

          {request.status === "approved" && (
            <div className="space-y-3 border-t border-neutral-100 pt-3 text-sm">
              {order.payment_status === "unpaid" ? (
                isArmourer ? (
                  <>
                    <p className="text-green-800">
                      Approved. Buy it on the supplier&apos;s site
                      {chosen.url ? (
                        <>
                          {" "}
                          (
                          <a href={chosen.url} target="_blank" rel="noreferrer" className="underline">
                            open the listing
                          </a>
                          )
                        </>
                      ) : null}
                      , then record it here.
                    </p>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-neutral-50 p-3">
                      <dt className="text-neutral-500">Quantity</dt>
                      <dd>{order.quantity}</dd>
                      <dt className="text-neutral-500">Deliver to</dt>
                      <dd>{DELIVERY_ADDRESS}</dd>
                      <dt className="text-neutral-500">Recipient</dt>
                      <dd>{profile.delivery_name || profile.full_name}</dd>
                    </dl>
                    <PurchaseForm
                      requestId={id_}
                      estimate={Math.round(chosen.landed_unit_gbp * order.quantity * 100) / 100}
                      payers={payers}
                      defaultPayerId={profile.id}
                    />
                  </>
                ) : (
                  <p className="text-green-800">Approved. An armourer will order it.</p>
                )
              ) : (
                <div className="space-y-1">
                  <p>
                    <span className="font-medium">Paid</span>{" "}
                    {order.amount_paid_gbp !== null ? gbp.format(order.amount_paid_gbp) : ""} by{" "}
                    {order.payer_id ? (names.get(order.payer_id) ?? "someone") : "someone"}
                    {order.paid_at ? ` on ${timeFmt.format(new Date(order.paid_at))}` : ""}
                    {receiptUrl && (
                      <>
                        {" · "}
                        <a href={receiptUrl} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                          View receipt
                        </a>
                      </>
                    )}
                  </p>
                  {order.payment_status === "reimbursed" ? (
                    <p>
                      <span className="font-medium">Repaid</span>
                      {order.reimbursed_by ? ` by ${names.get(order.reimbursed_by) ?? "the treasurer"}` : ""}
                      {order.reimbursed_at ? ` on ${timeFmt.format(new Date(order.reimbursed_at))}` : ""}
                    </p>
                  ) : isTreasurer ? (
                    <ActionButton
                      action={markReimbursed.bind(null, id_)}
                      label={`Mark repaid to ${order.payer_id ? (names.get(order.payer_id) ?? "the payer") : "the payer"}`}
                      variant="primary"
                      confirm={`Have you repaid ${order.amount_paid_gbp !== null ? gbp.format(order.amount_paid_gbp) : "it"} to ${order.payer_id ? (names.get(order.payer_id) ?? "the payer") : "the payer"}?`}
                    />
                  ) : (
                    <p className="text-neutral-600">Waiting for the treasurer to repay it.</p>
                  )}
                </div>
              )}

              {order.payment_status !== "unpaid" && (
                <div className="space-y-1">
                  {order.delivery_status === "received" ? (
                    <p>
                      <span className="font-medium">Received</span>
                      {order.received_by ? ` by ${names.get(order.received_by) ?? "someone"}` : ""}
                      {order.received_at ? ` on ${timeFmt.format(new Date(order.received_at))}` : ""}
                    </p>
                  ) : (
                    <>
                      <p className="text-neutral-600">Ordered. Waiting for delivery.</p>
                      {isOfficer && (
                        <ActionButton
                          action={markReceived.bind(null, id_)}
                          label="Mark received"
                          variant="ghost"
                          confirm="Has it arrived?"
                        />
                      )}
                    </>
                  )}
                </div>
              )}

              {order.payment_status === "reimbursed" && order.delivery_status === "received" && (
                <p className="font-medium text-green-800">Done: bought, repaid and received.</p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Cancel an open request */}
      {isArmourer &&
        ["researching", "shortlisted", "awaiting_approval", "approved", "rejected"].includes(request.status) &&
        (!order || order.payment_status === "unpaid") && (
        <ActionButton
          action={cancelRequest.bind(null, id_)}
          label="Cancel request"
          variant="ghost"
          confirm="Cancel this request?"
        />
      )}
    </AppShell>
  );
}
