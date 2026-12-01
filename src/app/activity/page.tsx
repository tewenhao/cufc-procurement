import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { AuditEvent, Profile } from "@/lib/types";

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

function describe(e: AuditEvent): string {
  const thing = TABLE_LABEL[e.entity_table] ?? e.entity_table;
  const row = (e.details.row ?? {}) as Record<string, unknown>;
  const name = (row.name ?? row.full_name ?? row.item ?? row.title) as string | undefined;
  const suffix = name ? `: ${name}` : "";

  if (e.event_type.endsWith(".created")) return `Added ${thing}${suffix}`;
  if (e.event_type.endsWith(".deleted")) return `Removed ${thing}${suffix}`;
  if (e.event_type.includes(".status.")) {
    return `Moved ${thing} to ${e.event_type.split(".status.")[1].replace(/_/g, " ")}`;
  }
  const changes = Object.keys((e.details.changes ?? {}) as object);
  return `Changed ${thing} (${changes.join(", ").replace(/_/g, " ")})`;
}

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/London",
});

export default async function ActivityPage() {
  const profile = await requireRole(["armourer", "treasurer"]);
  const supabase = await createClient();

  const [{ data: events }, { data: people }, { data: brokenAt, error: verifyError }] =
    await Promise.all([
      supabase
        .from("audit_events")
        .select("id, occurred_at, actor_id, actor_kind, event_type, entity_table, entity_id, details, hash")
        .order("id", { ascending: false })
        .limit(PAGE_SIZE),
      supabase.from("profiles").select("id, full_name"),
      supabase.rpc("verify_audit_chain"),
    ]);

  const names = new Map(
    ((people ?? []) as Pick<Profile, "id" | "full_name">[]).map((p) => [p.id, p.full_name]),
  );
  const list = (events ?? []) as AuditEvent[];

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
            return (
              <li key={e.id} className="px-4 py-3">
                <p className="text-sm">
                  <span className="font-medium">{who}</span> · {describe(e)}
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
