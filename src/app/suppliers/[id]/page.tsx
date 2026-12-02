import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Supplier } from "@/lib/types";
import { updateSupplier } from "../actions";
import { ArchiveButton } from "./archive-button";
import { PriceList } from "./price-list";
import { importPriceList } from "./price-list-actions";
import type { ImportSummary } from "@/lib/price-list/summary";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Supplier" };

const SOURCE_LABEL: Record<Supplier["added_via"], string> = {
  manual: "Added by hand",
  purchase: "Added from a purchase",
  research: "Found by the agent",
};

export default async function SupplierPage({ params }: PageProps<"/suppliers/[id]">) {
  const { id } = await params;
  const profile = await requireProfile();
  const canEdit = profile.role === "armourer";

  const supabase = await createClient();
  const { data } = await supabase.from("suppliers").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const supplier = data as Supplier;

  const { data: priceRows } = await supabase
    .from("price_list_items")
    .select("sku, order_code, name, section, unit_price, currency, url, list_date, source_file, imported_at")
    .eq("supplier_id", id)
    .order("sku")
    .range(0, 4999);
  const priceItems = priceRows ?? [];

  // What changed in the latest upload (officers can read the audit log).
  const { data: lastImport } = await supabase
    .from("audit_events")
    .select("occurred_at, details")
    .eq("entity_table", "suppliers")
    .eq("entity_id", id)
    .eq("event_type", "price_list.imported")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <AppShell profile={profile} title={supplier.name}>
      <p className="mb-4 text-sm text-neutral-600">
        {SOURCE_LABEL[supplier.added_via]} ·{" "}
        <Link href="/suppliers" className="hover:underline">
          Back to suppliers
        </Link>
      </p>
      <SupplierForm
        action={updateSupplier.bind(null, supplier.id)}
        supplier={supplier}
        submitLabel="Save changes"
        readOnly={!canEdit}
      />
      {canEdit && (
        <div className="mt-4">
          <ArchiveButton id={supplier.id} archived={supplier.archived} />
        </div>
      )}
      <PriceList
        items={priceItems}
        listDate={priceItems[0]?.list_date ?? null}
        sourceFile={priceItems[0]?.source_file ?? null}
        importedAt={priceItems[0]?.imported_at ?? null}
        canImport={canEdit}
        importAction={importPriceList.bind(null, supplier.id)}
        lastImport={
          lastImport
            ? { at: lastImport.occurred_at as string, summary: lastImport.details as ImportSummary }
            : null
        }
      />
      <section className="mt-8">
        <h2 className="mb-2 font-medium">Past orders</h2>
        <p className="text-sm text-neutral-500">
          Orders will show here once requests are live.
        </p>
      </section>
    </AppShell>
  );
}
